import type { ExecutionData, TimelineStep } from '../types/execution.types';
import { isRawMaterialsStepCompleteForNavigation } from './rawMaterialsNavigation';

const hasOwn = (value: Record<string, unknown>, key: string): boolean =>
	Object.prototype.hasOwnProperty.call(value, key);

function getInspectionBucket(
	step: TimelineStep,
	prcAggregatedSteps: Record<string, unknown> | undefined
): Record<string, unknown> | undefined {
	const prcTemplateStepId = step.stepData?.prcTemplateStepId;
	if (step.type !== 'inspection' || !prcTemplateStepId) return undefined;
	return prcAggregatedSteps?.[prcTemplateStepId.toString()] as Record<string, unknown> | undefined;
}

export function hasInspectionParameterData(
	step: TimelineStep,
	prcAggregatedSteps: Record<string, unknown> | undefined
): boolean {
	const bucket = getInspectionBucket(step, prcAggregatedSteps);
	const parameters = step.inspectionParameters ?? [];
	if (!bucket || parameters.length === 0) return false;

	return parameters.every(parameter => hasOwn(bucket, parameter.id.toString()));
}

function hasSequenceGroupData(step: TimelineStep, prcAggregatedSteps: Record<string, unknown> | undefined): boolean {
	if (step.type !== 'sequence' || !step.stepGroup || !step.prcTemplateStepId) return false;
	const templateBucket = prcAggregatedSteps?.[step.prcTemplateStepId.toString()] as Record<string, unknown> | undefined;
	const groupBucket = templateBucket?.[step.stepGroup.id.toString()] as Record<string, unknown> | undefined;
	if (!groupBucket) return false;

	return step.stepGroup.steps.every(subStep => hasOwn(groupBucket, subStep.id.toString()));
}

export function isTimelineStepComplete(
	step: TimelineStep,
	prcAggregatedSteps: Record<string, unknown> | undefined,
	executionData?: ExecutionData
): boolean {
	switch (step.type) {
		case 'setup': {
			const metadata = prcAggregatedSteps?.prcmetadata;
			return !!metadata && typeof metadata === 'object' && Object.keys(metadata as Record<string, unknown>).length > 0;
		}
		case 'rawMaterials':
			return executionData
				? isRawMaterialsStepCompleteForNavigation({
						...executionData,
						prcAggregatedSteps
					})
				: prcAggregatedSteps?.rawMaterials !== undefined;
		case 'bom':
			return prcAggregatedSteps?.bom !== undefined;
		case 'sequence': {
			if (!hasSequenceGroupData(step, prcAggregatedSteps) || !step.stepGroup || !step.prcTemplateStepId) return false;
			const templateBucket = prcAggregatedSteps?.[step.prcTemplateStepId.toString()] as Record<string, unknown>;
			const groupBucket = templateBucket[step.stepGroup.id.toString()] as Record<string, unknown>;
			const ctqApproved = !step.ctq || groupBucket.ctqApproved === true || groupBucket.partialCtqApprove === true;
			return groupBucket.productionApproved === true && groupBucket.stepCompleted === true && ctqApproved;
		}
		case 'inspection': {
			if (!hasInspectionParameterData(step, prcAggregatedSteps)) return false;
			const bucket = getInspectionBucket(step, prcAggregatedSteps);
			if (!bucket) return false;
			const ctqApproved = !step.ctq || bucket.ctqApproved === true || bucket.partialCtqApprove === true;
			return bucket.productionApproved === true && bucket.stepCompleted === true && ctqApproved;
		}
		case 'sapConfirmations': {
			const sap = prcAggregatedSteps?.sapConfirmations as Record<string, unknown> | undefined;
			return sap?.stepCompleted === true;
		}
	}
}

export function getExecutionFrontierIndex(
	steps: TimelineStep[],
	prcAggregatedSteps: Record<string, unknown> | undefined,
	executionData?: ExecutionData
): number {
	if (steps.length === 0) return 0;
	const firstIncompleteIndex = steps.findIndex(
		step => !isTimelineStepComplete(step, prcAggregatedSteps, executionData)
	);
	return firstIncompleteIndex === -1 ? steps.length - 1 : firstIncompleteIndex;
}

/**
 * SAP confirmations stays reachable at every point in an execution so operators can review
 * postings and retry failures while earlier steps are still open. The all-steps-complete
 * requirement lives on its Complete PRC action instead — see `areNonSapStepsComplete`.
 */
export function isAlwaysAccessibleStep(step: TimelineStep | undefined): boolean {
	return step?.type === 'sapConfirmations';
}

/**
 * True when every step other than SAP confirmations is complete. This gates the Complete PRC
 * action, which is why the SAP card itself is exempt from the navigation frontier.
 */
export function areNonSapStepsComplete(
	steps: TimelineStep[],
	prcAggregatedSteps: Record<string, unknown> | undefined,
	executionData?: ExecutionData
): boolean {
	return steps
		.filter(step => !isAlwaysAccessibleStep(step))
		.every(step => isTimelineStepComplete(step, prcAggregatedSteps, executionData));
}

/**
 * While a SAP call is failing, steps that are completed or in-progress stay open; pending steps
 * are closed. SAP confirmations is always open. See `isReadOnlyWhileSapBlocked` for which are editable.
 */
export function isOpenWhileSapBlocked(step: TimelineStep | undefined): boolean {
	return isAlwaysAccessibleStep(step) || step?.status === 'completed' || step?.status === 'in-progress';
}

/**
 * While a SAP call is failing, the step in progress stays actionable so it can still be approved
 * and completed; completed steps are open to view only. SAP confirmations is never read-only.
 */
export function isReadOnlyWhileSapBlocked(step: TimelineStep | undefined, sapBlocked: boolean): boolean {
	if (!sapBlocked) return false;
	return !isAlwaysAccessibleStep(step) && step?.status !== 'in-progress';
}

/**
 * `sapBlocked` is true while a SAP call for this execution is failing (see `findFailedSapCalls`).
 * Steps not yet completed are then closed until the failure is retried successfully.
 */
export function canAccessStepIndex(
	targetIndex: number,
	frontierIndex: number,
	step?: TimelineStep,
	sapBlocked = false
): boolean {
	if (targetIndex < 0) return false;
	if (isAlwaysAccessibleStep(step)) return true;
	if (sapBlocked) return isOpenWhileSapBlocked(step);
	return targetIndex <= frontierIndex;
}

// REVERTED: CTQ sequence sub-steps no longer require the quality permission to fill.
// Uncommenting this restores the predicate; its callers in StepDetailView.tsx,
// SequenceStep.tsx and execute-prc/index.tsx are commented out in the same way.
//
// /** Permission a user must hold to enter data on a sequence sub-step marked CTQ. */
// export const CTQ_FILL_PERMISSION = 'PRC_APPROVE_QUALITY';
//
// /**
//  * True when a sequence sub-step is CTQ and the current user may not fill it.
//  *
//  * The lock is a hard stop: the sub-step's inputs are disabled and it cannot be completed,
//  * so the group stalls there until someone with the quality permission takes over. That is
//  * deliberate — sub-steps are navigated in order and `canGoNextSubStep` already refuses to
//  * advance past an unfilled one, so there is nothing extra to block.
//  *
//  * Only CTQ gates. CTA and CTP are classification tags with no execution behaviour, and
//  * inspection parameters are out of scope — this applies to sequence sub-steps alone.
//  */
// export function isCtqFillLocked(subStep: { ctq?: boolean } | null | undefined, hasQualityPermission: boolean): boolean {
// 	return Boolean(subStep?.ctq) && !hasQualityPermission;
// }

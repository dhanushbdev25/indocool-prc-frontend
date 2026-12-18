import { describe, expect, it } from 'vitest';
import type { TimelineStep } from '../types/execution.types';
import { canEditStepForRole } from './roleStepAccess';

const makeStep = (overrides: Partial<TimelineStep>): TimelineStep => ({
	stepNumber: 1,
	type: 'setup',
	title: 'Step',
	description: '',
	status: 'pending',
	ctq: false,
	...overrides
});

describe('canEditStepForRole', () => {
	it('allows all roles to access sapConfirmations', () => {
		const sapStep = makeStep({ type: 'sapConfirmations', title: 'SAP confirmations' });

		expect(canEditStepForRole(sapStep, 'Quality')).toBe(true);
		expect(canEditStepForRole(sapStep, 'Production')).toBe(true);
		expect(canEditStepForRole(sapStep, 'Admin')).toBe(true);
		expect(canEditStepForRole(sapStep, undefined)).toBe(true);
	});

	it('keeps Quality restricted to quality-approved inspections for non-SAP steps', () => {
		const qualityInspection = makeStep({
			type: 'inspection',
			inspectionMetadata: {
				id: 1,
				updatedAt: '',
				inspectionId: '1',
				inspectionName: 'Demould',
				approveByQuality: true
			}
		});
		const sequenceStep = makeStep({ type: 'sequence' });

		expect(canEditStepForRole(qualityInspection, 'Quality')).toBe(true);
		expect(canEditStepForRole(sequenceStep, 'Quality')).toBe(false);
		expect(canEditStepForRole(qualityInspection, 'Production')).toBe(false);
		expect(canEditStepForRole(sequenceStep, 'Production')).toBe(true);
	});
});

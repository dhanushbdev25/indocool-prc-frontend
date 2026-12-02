import type { SapConfirmationLogItem } from '../../../store/api/business/sap-job-runs/sap-job-runs.validators';

/**
 * Raw-material fetches are logged alongside the postings with this operation id. They read from
 * SAP rather than post to it, and their `success` flag is set by the fetch job rather than taken
 * from a SAP posting response, so they never block an execution.
 */
export const RAW_MATERIAL_FETCH_OPERATION = 'PO_ACTUAL_RM_FETCH';

/** One key per SAP call target: the call type (operation confirmation or GR post) plus the operation. */
const callKey = (log: SapConfirmationLogItem) =>
	[typeof log.type === 'string' ? log.type : '', log.operationId, log.operationText].join('::');

const isRawMaterialFetch = (log: SapConfirmationLogItem) => log.operationId === RAW_MATERIAL_FETCH_OPERATION;

const triggeredAtMs = (log: SapConfirmationLogItem) => {
	const ms = Date.parse(log.triggeredAt);
	return Number.isNaN(ms) ? 0 : ms;
};

/**
 * The SAP calls whose most recent attempt failed — one entry per call target.
 *
 * SAP postings count (operation confirmations and the Goods Receipt post), judged by the `success`
 * flag recorded from SAP's response; raw-material fetches are ignored. A target that failed and was later retried successfully is no longer failing, so a successful
 * retry lifts the block.
 */
export function findFailedSapCalls(logs: readonly SapConfirmationLogItem[]): SapConfirmationLogItem[] {
	const latest = new Map<string, SapConfirmationLogItem>();
	for (const log of logs) {
		if (isRawMaterialFetch(log)) continue;
		const key = callKey(log);
		const current = latest.get(key);
		const newer =
			!current ||
			triggeredAtMs(log) > triggeredAtMs(current) ||
			(triggeredAtMs(log) === triggeredAtMs(current) && log.id > current.id);
		if (newer) latest.set(key, log);
	}
	return [...latest.values()].filter(log => log.success !== true);
}

/** Human-readable label for a failed call, e.g. "30 — Cutting Work Center". */
export function sapCallLabel(log: SapConfirmationLogItem): string {
	return [log.operationId, log.operationText].filter(part => part?.trim()).join(' — ') || 'SAP call';
}

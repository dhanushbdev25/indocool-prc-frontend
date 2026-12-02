import type { SapConfirmationLogItem } from '../../../store/api/business/sap-job-runs/sap-job-runs.validators';

/**
 * One key per SAP call target: the call type (operation confirmation or GR post) plus the
 * operation. Raw-material fetches are logged as confirmations with operation `PO_ACTUAL_RM_FETCH`,
 * so they get a key of their own too.
 */
const callKey = (log: SapConfirmationLogItem) =>
	[typeof log.type === 'string' ? log.type : '', log.operationId, log.operationText].join('::');

const triggeredAtMs = (log: SapConfirmationLogItem) => {
	const ms = Date.parse(log.triggeredAt);
	return Number.isNaN(ms) ? 0 : ms;
};

/**
 * The SAP calls whose most recent attempt failed — one entry per call target.
 *
 * Every call counts (operation confirmations, raw-material fetches and the Goods Receipt post).
 * A target that failed and was later retried successfully is no longer failing, so a successful
 * retry lifts the block.
 */
export function findFailedSapCalls(logs: readonly SapConfirmationLogItem[]): SapConfirmationLogItem[] {
	const latest = new Map<string, SapConfirmationLogItem>();
	for (const log of logs) {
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

import { describe, expect, it } from 'vitest';
import type { SapConfirmationLogItem } from '../../../store/api/business/sap-job-runs/sap-job-runs.validators';
import { findFailedSapCalls, sapCallLabel } from './sapFailures';

let nextId = 1;
const log = (
	operationId: string,
	operationText: string,
	success: boolean,
	triggeredAt: string,
	type = 'CONFIRMATION'
): SapConfirmationLogItem => ({
	id: nextId++,
	prcExecutionId: 1,
	operationId,
	operationText,
	requestUrl: '',
	requestBody: null,
	httpStatus: success ? 201 : 400,
	success,
	errorMessage: success ? null : 'Request failed with status code 400',
	triggeredAt,
	type
});

describe('findFailedSapCalls', () => {
	it('is empty when nothing has been posted', () => {
		expect(findFailedSapCalls([])).toEqual([]);
	});

	it('reports an operation whose only post failed', () => {
		const failed = log('10', 'Moulding', false, '2026-11-28T05:03:18Z');
		expect(findFailedSapCalls([failed, log('30', 'Cutting', true, '2026-11-28T05:04:00Z')])).toEqual([failed]);
	});

	// 73611 on QA: Moulding failed with HTTP 500, then the retry went through.
	it('does not report an operation that was retried successfully', () => {
		const logs = [
			log('10', 'Moulding', false, '2026-11-24T05:38:06Z'),
			log('10', 'Moulding', true, '2026-11-24T06:33:59Z')
		];
		expect(findFailedSapCalls(logs)).toEqual([]);
	});

	it('reports an operation whose latest attempt failed after an earlier success', () => {
		const latest = log('10', 'Moulding', false, '2026-11-24T07:00:00Z');
		expect(findFailedSapCalls([log('10', 'Moulding', true, '2026-11-24T06:00:00Z'), latest])).toEqual([latest]);
	});

	it('orders attempts by time, not by position in the list', () => {
		const logs = [
			log('10', 'Moulding', true, '2026-11-24T08:00:00Z'),
			log('10', 'Moulding', false, '2026-11-24T07:00:00Z')
		];
		expect(findFailedSapCalls(logs)).toEqual([]);
	});

	it('counts a failed Goods Receipt post', () => {
		const gr = log('GR', 'Goods Receipt posting', false, '2026-11-24T06:10:00Z', 'GR_POST');
		expect(findFailedSapCalls([gr])).toEqual([gr]);
	});

	it('ignores raw-material fetches, failed or not', () => {
		const rm = log('PO_ACTUAL_RM_FETCH', 'PO reservation fetch', false, '2026-11-24T06:00:00Z');
		expect(findFailedSapCalls([rm])).toEqual([]);
	});

	it('reports one entry per failing operation however many times it failed', () => {
		const logs = [
			log('30', 'Cutting', false, '2026-11-14T15:03:00Z'),
			log('30', 'Cutting', false, '2026-11-14T15:10:00Z'),
			log('30', 'Cutting', false, '2026-11-14T15:20:00Z')
		];
		expect(findFailedSapCalls(logs)).toEqual([logs[2]]);
	});
});

describe('sapCallLabel', () => {
	it('joins the operation id and text', () => {
		expect(sapCallLabel(log('30', 'Cutting Work Center', false, ''))).toBe('30 — Cutting Work Center');
	});

	it('falls back when the call has no operation', () => {
		expect(sapCallLabel(log('', '', false, ''))).toBe('SAP call');
	});
});

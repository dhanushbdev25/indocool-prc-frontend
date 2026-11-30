import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { StepPreviewData } from '../../../types/execution.types';

vi.mock('@mui/icons-material', () => ({
	ArrowBack: () => null,
	CheckCircle: () => null,
	Visibility: () => null,
	Check: () => null,
	ArrowForward: () => null,
	AccessTime: () => null,
	ArrowDropDown: () => null,
	ExpandMore: () => null,
	ExpandLess: () => null,
	Warning: () => null,
	Error: () => null
}));

const imageDisplayCalls: Array<{ imageUrl: string; annotations: unknown[] }> = [];
vi.mock('./ImageDisplay', () => ({
	default: (props: { imageUrl: string; annotations: unknown[] }) => {
		imageDisplayCalls.push({ imageUrl: props.imageUrl, annotations: props.annotations });
		return null;
	}
}));

vi.mock('../../../../../hooks/useCurrentRole', () => ({
	useCurrentRole: () => ({ hasPermission: () => true, role: 'OPERATOR' })
}));

vi.mock('../../../../../store/api/business/prc-execution/prc-execution.api', () => ({
	useFetchOperationDelayReasonComboQuery: () => ({ data: [], isLoading: false })
}));

import StepPreview from './StepPreview';

const noop = () => {};

const PARAM_ID = 17174;

const savedRow = {
	'Inspection Date': '2026-08-29',
	'Employee Code': '9946',
	'Employee Name': 'JAGADESHAN P'
};

const previewWith = (value: unknown): StepPreviewData =>
	({
		stepNumber: 3,
		title: 'Demoulding Inspection',
		type: 'inspection',
		ctq: false,
		data: { [PARAM_ID]: { value } },
		inspectionParameters: [
			{
				id: PARAM_ID,
				parameterName: 'Inspector details',
				type: 'fixed-table',
				ctq: false,
				role: 'Quality',
				columns: [],
				specification: '',
				order: 1,
				version: 1,
				isLatest: true,
				createdAt: '',
				updatedAt: '',
				inspectionId: 1,
				tableConfig: {
					columns: [
						{ name: 'Inspection Date', type: 'date' },
						{ name: 'Employee Code', type: 'number' },
						{ name: 'Employee Name', type: 'text' }
					],
					rows: [
						{
							cells: {
								'Inspection Date': { value: '', readOnly: false },
								'Employee Code': { value: '', readOnly: false },
								'Employee Name': { value: '', readOnly: false }
							}
						}
					]
				}
			}
		],
		productionApproved: false,
		ctqApproved: false,
		stepCompleted: true
	}) as unknown as StepPreviewData;

const renderPreview = (value: unknown) =>
	render(
		<StepPreview
			previewData={previewWith(value)}
			onBackToStep={noop}
			onApproveProduction={noop}
			onApproveCTQ={noop}
			onPartialApproveCTQ={noop}
			onProceedToNext={noop}
			embeddedReportMode
		/>
	);

describe('StepPreview fixed-table rows', () => {
	it('renders rows stored as an array', () => {
		renderPreview([savedRow]);

		expect(screen.getByText('1 row')).toBeInTheDocument();
		expect(screen.getByText('9946')).toBeInTheDocument();
		expect(screen.getByText('JAGADESHAN P')).toBeInTheDocument();
		expect(screen.getByText('29/08/2026')).toBeInTheDocument();
	});

	// Re-saving a step used to spread the row array into an index-keyed object, which is the shape
	// nearly every stored execution holds. The sheet read as empty — "0 rows" and no cells.
	it('renders rows stored as an index-keyed object', () => {
		renderPreview({ 0: savedRow });

		expect(screen.getByText('1 row')).toBeInTheDocument();
		expect(screen.getByText('9946')).toBeInTheDocument();
		expect(screen.getByText('JAGADESHAN P')).toBeInTheDocument();
		expect(screen.getByText('29/08/2026')).toBeInTheDocument();
	});

	it('formats each cell by its own data type when per-cell types are on', () => {
		const preview = previewWith([{ ...savedRow, 'Employee Name': '2026-09-01' }]);
		const tableConfig = (preview.inspectionParameters as unknown as Array<{ tableConfig: Record<string, unknown> }>)[0]
			.tableConfig;
		tableConfig.cellTypes = true;
		(tableConfig.rows as Array<{ cells: Record<string, Record<string, unknown>> }>)[0].cells['Employee Name'].type =
			'date';
		render(
			<StepPreview
				previewData={preview}
				onBackToStep={noop}
				onApproveProduction={noop}
				onApproveCTQ={noop}
				onPartialApproveCTQ={noop}
				onProceedToNext={noop}
				embeddedReportMode
			/>
		);

		expect(screen.getByText('01/09/2026')).toBeInTheDocument();
		// The column header no longer claims a type the cells may not share.
		expect(screen.queryByText('Text')).not.toBeInTheDocument();
	});

	it('leaves out the Row Images column when no row has an image', () => {
		renderPreview([savedRow, { ...savedRow, 'Employee Code': '1234' }]);

		expect(screen.queryByRole('columnheader', { name: 'Row Images' })).not.toBeInTheDocument();
		expect(screen.queryByText('No row annotations')).not.toBeInTheDocument();
	});

	it('keeps the Row Images column when at least one row has an image', () => {
		const preview = previewWith([savedRow, { ...savedRow, 'Employee Code': '1234' }]);
		(preview.data as Record<number, Record<string, unknown>>)[PARAM_ID].rowAnnotations = [
			{ rowIndex: 1, annotations: [{ imageFileName: 'row-1.jpg', regions: [] }] }
		];
		render(
			<StepPreview
				previewData={preview}
				onBackToStep={noop}
				onApproveProduction={noop}
				onApproveCTQ={noop}
				onPartialApproveCTQ={noop}
				onProceedToNext={noop}
				embeddedReportMode
			/>
		);

		expect(screen.getByRole('columnheader', { name: 'Row Images' })).toBeInTheDocument();
		// The row without an image still says so.
		expect(screen.getAllByText('No row annotations')).toHaveLength(1);
	});

	it('shows an image mapped to a row in that row even when nobody marked it', () => {
		imageDisplayCalls.length = 0;
		const preview = previewWith([savedRow]);
		(preview.inspectionParameters as unknown as Array<Record<string, unknown>>)[0].rowMappings = [
			{ rowIndex: 0, fileName: [{ fileName: 'row-1.jpg', filePath: 'files/part_drawings/row-1.jpg' }] }
		];
		render(
			<StepPreview
				previewData={preview}
				onBackToStep={noop}
				onApproveProduction={noop}
				onApproveCTQ={noop}
				onPartialApproveCTQ={noop}
				onProceedToNext={noop}
				embeddedReportMode
			/>
		);

		expect(screen.getByRole('columnheader', { name: 'Row Images' })).toBeInTheDocument();
		expect(screen.queryByText('No row annotations')).not.toBeInTheDocument();
		expect(imageDisplayCalls).toHaveLength(1);
		expect(imageDisplayCalls[0].imageUrl).toMatch(/\/files\/part_drawings\/row-1\.jpg$/);
		expect(imageDisplayCalls[0].annotations).toEqual([]);
	});
});

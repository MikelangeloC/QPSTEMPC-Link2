import {
  formatPhp,
  type LoanAssessmentResult,
  type LoanCalculationInputs,
  type LoanProductDefinition,
  type ScheduleInstallmentRow,
  type TermComparisonRow,
} from './loanCalculatorEngine.ts';

function sanitizeCsvCell(val: string | number): string {
  const str = String(val ?? '');
  // Neutralize spreadsheet formula injection (=, +, -, @, tab, CR)
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function formatInvariantDecimal(value: number): string {
  return (Number.isFinite(value) ? value : 0).toFixed(2);
}

/**
 * Generates an RFC-4180 spreadsheet-ready CSV for the scheduled repayment installments
 * with ISO YYYY-MM-DD dates and invariant decimal currency values.
 */
export function buildScheduleCsvContent(
  assessment: LoanAssessmentResult,
  inputs: LoanCalculationInputs,
  schedule: ScheduleInstallmentRow[]
): string {
  const headers = [
    'Installment',
    'DueDate',
    'BeginningBalance',
    'Principal',
    'Interest',
    'Surcharge',
    'TotalPayment',
    'EndingBalance',
    'LoanProduct',
    'BorrowerCategory',
    'BorrowerName',
  ];

  const rows = schedule.map((row) => [
    row.installmentNumber,
    row.dueDate,
    formatInvariantDecimal(row.beginningBalance),
    formatInvariantDecimal(row.principalPayment),
    formatInvariantDecimal(row.interestPayment),
    formatInvariantDecimal(row.surchargePayment),
    formatInvariantDecimal(row.totalPayment),
    formatInvariantDecimal(row.endingBalance),
    assessment.productName,
    assessment.borrowerCategory,
    inputs.memberName || 'Walk-in Member',
  ]);

  return [
    headers.map(sanitizeCsvCell).join(','),
    ...rows.map((r) => r.map(sanitizeCsvCell).join(',')),
  ].join('\r\n');
}

export function downloadScheduleCsv(
  assessment: LoanAssessmentResult,
  inputs: LoanCalculationInputs,
  schedule: ScheduleInstallmentRow[],
  assessmentCode?: string
): void {
  const csv = buildScheduleCsvContent(assessment, inputs, schedule);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const slug = (assessmentCode || assessment.productName.replace(/[^A-Za-z0-9]+/g, '_')).slice(0, 40);
  a.href = url;
  a.download = `QPSTEMPC_Repayment_Schedule_${slug}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function pdfPhp(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return `PHP ${safe.toLocaleString('en-PH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

/**
 * Exports a paginated landscape PDF containing:
 * - Institutional header & assessment metadata
 * - Member & loan summary
 * - Release and outstanding deductions + Net Proceeds
 * - Policy guidance & DepEd APDS compliance disclosure
 * - Term comparison table (when available)
 * - Full detailed repayment schedule (when applicable)
 */
export async function downloadAssessmentPdf(params: {
  assessment: LoanAssessmentResult;
  inputs: LoanCalculationInputs;
  product: LoanProductDefinition;
  comparison: TermComparisonRow[];
  schedule: ScheduleInstallmentRow[];
  assessorName: string;
  assessmentCode?: string;
  configVersion?: number;
}): Promise<void> {
  const {
    assessment,
    inputs,
    product,
    comparison,
    schedule,
    assessorName,
    assessmentCode,
    configVersion,
  } = params;

  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'pt',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 32;
  let y = 34;

  // Institutional Header Bar
  doc.setFillColor(46, 125, 50); // #2E7D32
  doc.rect(margin, y - 14, pageWidth - margin * 2, 34, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('QPSTEMPC — Member Loan Assessment Report', margin + 12, y + 6);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const metaRight = `${assessmentCode ? `${assessmentCode} · ` : ''}Config v${configVersion ?? 1} · Generated ${new Date().toLocaleDateString('en-PH')}`;
  doc.text(metaRight, pageWidth - margin - 12, y + 6, { align: 'right' });

  y += 32;
  doc.setTextColor(30, 36, 30);

  // Member & Loan Summary Table (2-column pairs)
  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    theme: 'grid',
    styles: { fontSize: 8.5, cellPadding: 4.5, textColor: [30, 36, 30], lineColor: [226, 229, 226] },
    headStyles: { fillColor: [238, 247, 234], textColor: [30, 36, 30], fontStyle: 'bold' },
    head: [['Borrower & Account Details', 'Value', 'Loan Computation Summary', 'Value']],
    body: [
      [
        'Member Name',
        inputs.memberName || 'Walk-in Member',
        'Loan Product',
        `${assessment.productName} (${product.shortCode})`,
      ],
      [
        'Member Code / Mem. No.',
        [inputs.memberCode, inputs.membershipNumber].filter(Boolean).join(' · ') || '—',
        'Gross Loan Amount',
        pdfPhp(assessment.grossAmount),
      ],
      [
        'Borrower Category / Age',
        `${assessment.borrowerCategory}${inputs.borrowerAge !== null ? ` · Age ${inputs.borrowerAge}` : ''}`,
        'Term & Annual Rate',
        `${assessment.effectiveTermMonths} mos @ ${assessment.effectiveAnnualRatePercent.toFixed(3)}% p.a. (${assessment.calculationMethod})`,
      ],
      [
        'Branch / Office',
        inputs.branchOrOffice || '—',
        assessment.calculationMethod === 'LumpSum'
          ? 'Total Due at Term End'
          : assessment.calculationMethod === 'NoAmortization'
            ? 'Settlement Total'
            : 'Monthly Amortization',
        assessment.calculationMethod === 'LumpSum'
          ? `${pdfPhp(assessment.totalScheduledPayments)}${assessment.lumpSumEndDate ? ` (Due ${assessment.lumpSumEndDate})` : ''}`
          : assessment.calculationMethod === 'NoAmortization'
            ? `${pdfPhp(assessment.totalScheduledPayments)} (No Amortization)`
            : `${pdfPhp(assessment.totalMonthlyPayment)}${assessment.monthlySurchargeAmount > 0 ? ` (incl. ${pdfPhp(assessment.monthlySurchargeAmount)} surcharge)` : ''}`,
      ],
      ...(assessment.carUnitPrice && assessment.carDownPaymentAmount !== null
        ? [
            [
              'Vehicle Unit Price / Down Payment',
              `${pdfPhp(assessment.carUnitPrice)} / ${pdfPhp(assessment.carDownPaymentAmount)}`,
              'Financed Loan Principal',
              pdfPhp(assessment.grossAmount),
            ],
          ]
        : []),
      ...(assessment.bonusAdditionalDeductionAmount > 0
        ? [
            [
              'Lump-Sum Interest / Bonus Deduction',
              `${pdfPhp(assessment.totalScheduledInterest)} / ${pdfPhp(assessment.bonusAdditionalDeductionAmount)}`,
              'Renewal Eligible',
              assessment.isEligibleForRenewal ? 'Yes' : 'No',
            ],
          ]
        : []),
      [
        'Monthly Net Pay / Share Capital',
        `${pdfPhp(inputs.monthlyNetPay)} / ${pdfPhp(inputs.existingShareCapital)}`,
        'Estimated Net Proceeds',
        pdfPhp(assessment.netProceeds),
      ],
      [
        'Prepared By',
        assessorName || 'QPSTEMPC Staff',
        'Decision Status',
        `${assessment.decisionHeadline}${assessment.postDeductionNetPay !== null ? ` (Post-NTHP: ${pdfPhp(assessment.postDeductionNetPay)})` : ''}`,
      ],
    ],
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 135, fillColor: [250, 250, 250] },
      1: { cellWidth: 230 },
      2: { fontStyle: 'bold', cellWidth: 145, fillColor: [250, 250, 250] },
      3: { cellWidth: 'auto', fontStyle: 'bold' },
    },
  });

  y = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 120;
  y += 14;

  const proceedsDeductions = assessment.deductions.filter((d) => d.category !== 'otc');
  const otcDeductions = assessment.otcCharges ?? assessment.deductions.filter((d) => d.category === 'otc');

  // Release & Outstanding Deductions Table (Proceeds ONLY)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(30, 36, 30);
  doc.text('Proceeds Deductions & Outstanding Payoffs', margin, y);
  y += 6;

  const netProceedsRowIndex = (proceedsDeductions.length > 0 ? proceedsDeductions.length : 1) + 1;
  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    theme: 'grid',
    styles: { fontSize: 8.5, cellPadding: 4, lineColor: [226, 229, 226] },
    headStyles: { fillColor: [245, 247, 245], textColor: [30, 36, 30], fontStyle: 'bold' },
    head: [['Deduction Item', 'Type', 'Notes', 'Amount (PHP)']],
    body: [
      ...(proceedsDeductions.length > 0
        ? proceedsDeductions.map((d) => [
            d.label,
            d.category === 'outstanding' ? 'Outstanding Payoff' : 'Proceeds Deduction',
            (d.note || '—').replace(/₱/g, 'PHP '),
            pdfPhp(d.amount),
          ])
        : [['No proceeds deductions configured', '—', '—', pdfPhp(0)]]),
      ['Total Proceeds Deductions', '', '', pdfPhp(assessment.totalDeductions)],
      ['ESTIMATED NET PROCEEDS', '', '', pdfPhp(assessment.netProceeds)],
    ],
    columnStyles: {
      3: { halign: 'right', fontStyle: 'bold', cellWidth: 110 },
    },
    didParseCell(data) {
      if (data.section === 'body' && data.row.index === netProceedsRowIndex) {
        data.cell.styles.fillColor = [238, 247, 234];
        data.cell.styles.textColor = [46, 125, 50];
        data.cell.styles.fontStyle = 'bold';
      }
    },
  });

  y = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 90;
  y += 14;

  if (otcDeductions.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(30, 36, 30);
    doc.text('Separate Over-the-Counter (OTC) Charges (Not Deducted from Proceeds)', margin, y);
    y += 6;

    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      theme: 'grid',
      styles: { fontSize: 8.5, cellPadding: 4, lineColor: [226, 229, 226] },
      headStyles: { fillColor: [241, 245, 249], textColor: [30, 36, 30], fontStyle: 'bold' },
      head: [['OTC Charge Item', 'Channel', 'Notes', 'Amount (PHP)']],
      body: [
        ...otcDeductions.map((d) => [
          d.label,
          'Paid Separately OTC',
          (d.note || '—').replace(/₱/g, 'PHP '),
          pdfPhp(d.amount),
        ]),
        ['Total Cash Due OTC', '', '', pdfPhp(assessment.totalOtcCharges)],
      ],
      columnStyles: {
        3: { halign: 'right', fontStyle: 'bold', cellWidth: 110 },
      },
    });

    y = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 60;
    y += 14;
  }

  // Policy Guidance & Decision Support
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(30, 36, 30);
  doc.text('Policy Guidance & Compliance Checks', margin, y);
  y += 6;

  const policyRows = assessment.policyChecks.map((pc) => [
    pc.severity === 'block' ? 'BLOCK' : pc.severity === 'warning' ? 'REVIEW' : 'PASS',
    pc.title,
    pc.detail.replace(/₱/g, 'PHP '),
  ]);
  if (assessment.reassessmentEstimate) {
    policyRows.push([
      'ADVISORY',
      'Reassessment Timing Estimate',
      assessment.reassessmentEstimate.note.replace(/₱/g, 'PHP '),
    ]);
  }
  if (assessment.depedComplianceNote) {
    policyRows.push([
      'DEPED APDS',
      'Regulatory Compliance Notice',
      assessment.depedComplianceNote.replace(/₱/g, 'PHP '),
    ]);
  }

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    theme: 'grid',
    styles: { fontSize: 8, cellPadding: 4, lineColor: [226, 229, 226] },
    headStyles: { fillColor: [245, 247, 245], textColor: [30, 36, 30], fontStyle: 'bold' },
    head: [['Status', 'Policy Rule', 'Guidance Detail']],
    body: policyRows,
    columnStyles: {
      0: { cellWidth: 72, fontStyle: 'bold' },
      1: { cellWidth: 195, fontStyle: 'bold' },
    },
  });

  y = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 80;

  // Term Comparison (when available)
  if (comparison.length > 0) {
    y += 14;
    if (y > doc.internal.pageSize.getHeight() - 120) {
      doc.addPage();
      y = 36;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(30, 36, 30);
    doc.text('Term & Loanable Capacity Comparison (Scheduled Payments Only — Excludes Release Deductions)', margin, y);
    y += 6;

    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      theme: 'grid',
      styles: { fontSize: 8.2, cellPadding: 4, lineColor: [226, 229, 226] },
      headStyles: { fillColor: [245, 247, 245], textColor: [30, 36, 30], fontStyle: 'bold' },
      head: [[
        'Term (Months)',
        'Annual Rate',
        'Suggested Max',
        'Monthly Payment',
        'Total Scheduled Interest',
        'Total Scheduled Payments',
        ...(assessment.isApds ? ['Post-Deduction NTHP', 'GAA P5k Check'] : []),
      ]],
      body: comparison.map((row) => [
        `${row.termMonths} mos${row.isCurrentTerm ? ' (Selected)' : ''}`,
        `${row.annualRatePercent.toFixed(3)}%`,
        row.suggestedLoanableAmount !== null ? pdfPhp(row.suggestedLoanableAmount) : '—',
        pdfPhp(row.monthlyPayment),
        pdfPhp(row.totalInterest),
        pdfPhp(row.totalScheduledPayments),
        ...(assessment.isApds
          ? [
              row.postDeductionNetPay !== null ? pdfPhp(row.postDeductionNetPay) : '—',
              row.meetsNthpFloor ? 'PASS' : 'BREACH',
            ]
          : []),
      ]),
      columnStyles: {
        1: { halign: 'right' },
        2: { halign: 'right', fontStyle: 'bold' },
        3: { halign: 'right' },
        4: { halign: 'right' },
        5: { halign: 'right' },
        6: { halign: 'right' },
      },
    });
  }

  // Detailed Repayment Schedule (on a fresh landscape page if long)
  if (schedule.length > 0) {
    doc.addPage();
    const sy = 36;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(30, 36, 30);
    doc.text(
      `Detailed Repayment Schedule — ${assessment.productName} (${schedule.length} Installments)`,
      margin,
      sy
    );

    const totalPrincipal = schedule.reduce((s, r) => s + r.principalPayment, 0);
    const totalInterest = schedule.reduce((s, r) => s + r.interestPayment, 0);
    const totalSurcharge = schedule.reduce((s, r) => s + r.surchargePayment, 0);
    const totalPaid = schedule.reduce((s, r) => s + r.totalPayment, 0);

    autoTable(doc, {
      startY: sy + 8,
      margin: { left: margin, right: margin },
      theme: 'striped',
      styles: { fontSize: 8, cellPadding: 3.5, lineColor: [226, 229, 226] },
      headStyles: { fillColor: [46, 125, 50], textColor: [255, 255, 255], fontStyle: 'bold' },
      head: [[
        '#',
        'Due Date',
        'Beginning Balance',
        'Principal',
        'Interest',
        'Surcharge',
        'Total Payment',
        'Ending Balance',
      ]],
      body: [
        ...schedule.map((r) => [
          String(r.installmentNumber),
          r.dueDate,
          pdfPhp(r.beginningBalance),
          pdfPhp(r.principalPayment),
          pdfPhp(r.interestPayment),
          pdfPhp(r.surchargePayment),
          pdfPhp(r.totalPayment),
          pdfPhp(r.endingBalance),
        ]),
        [
          'TOTAL',
          '',
          '',
          pdfPhp(totalPrincipal),
          pdfPhp(totalInterest),
          pdfPhp(totalSurcharge),
          pdfPhp(totalPaid),
          pdfPhp(0),
        ],
      ],
      columnStyles: {
        0: { halign: 'center', cellWidth: 38 },
        1: { halign: 'center', cellWidth: 82 },
        2: { halign: 'right' },
        3: { halign: 'right' },
        4: { halign: 'right' },
        5: { halign: 'right' },
        6: { halign: 'right', fontStyle: 'bold' },
        7: { halign: 'right' },
      },
    });
  }

  // Paginated Footers
  const pageCount = doc.getNumberOfPages();
  for (let p = 1; p <= pageCount; p += 1) {
    doc.setPage(p);
    doc.setFontSize(7.5);
    doc.setTextColor(107, 114, 107);
    doc.text(
      'Advisory Assessment Only — Subject to formal QPSTEMPC credit evaluation, verification, and cooperative policy approval.',
      margin,
      doc.internal.pageSize.getHeight() - 16
    );
    doc.text(
      `Page ${p} of ${pageCount}`,
      pageWidth - margin,
      doc.internal.pageSize.getHeight() - 16,
      { align: 'right' }
    );
  }

  const slug = (assessmentCode || assessment.productName.replace(/[^A-Za-z0-9]+/g, '_')).slice(0, 40);
  doc.save(`QPSTEMPC_Loan_Assessment_${slug}.pdf`);
}

export { formatPhp };

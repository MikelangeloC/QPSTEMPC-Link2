export type InquiryFieldType = 'text' | 'tel' | 'select' | 'date' | 'number';

export interface InquiryIntakeFieldDef {
  key: string;
  label: string;
  type: InquiryFieldType;
  required?: boolean;
  placeholder?: string;
  helperText?: string;
  options?: string[];
  prefillFrom?: 'fullName' | 'mobileNumber' | 'employeeNumber' | 'membershipNumber' | 'branchOrOffice';
  /** Only render / require this field when another field matches a non-empty value */
  showWhenFieldNotEquals?: { field: string; value: string };
  halfWidth?: boolean;
}

export interface InquirySubcategoryDef {
  slug: string;
  name: string;
  shortDescription: string;
  cardTitle?: string;
  cardSubtitle?: string;
  securityNote?: string;
  fields: InquiryIntakeFieldDef[];
  requiresAttachment?: boolean;
  allowAttachment?: boolean;
  attachmentLabel?: string;
  attachmentHint?: string;
  allowCustomSubject?: boolean;
  messagePlaceholder?: string;
  /** When true, the free-text message box is optional because structured card details already capture the request */
  messageOptional?: boolean;
}

export const REMITTANCE_OPTIONS = [
  'Bank Transfer (LandBank / DBP / BDO / BPI)',
  'GCash',
  'Maya',
  'Palawan Express',
  'Cebuana Lhuillier',
  'Over-the-Counter Pickup (QPSTEMPC Branch)',
] as const;

export const OVER_THE_COUNTER_OPTION = 'Over-the-Counter Pickup (QPSTEMPC Branch)';

const REMITTANCE_CARD_BASE_FIELDS: InquiryIntakeFieldDef[] = [
  {
    key: 'fullName',
    label: 'Full Name',
    type: 'text',
    required: true,
    placeholder: 'Enter your complete name',
    prefillFrom: 'fullName',
    halfWidth: true,
  },
  {
    key: 'employeeNumber',
    label: 'Employee Number',
    type: 'text',
    required: true,
    placeholder: 'e.g., DepEd / Agency Employee No.',
    prefillFrom: 'employeeNumber',
    halfWidth: true,
  },
  {
    key: 'contactNumber',
    label: 'Contact Number',
    type: 'tel',
    required: true,
    placeholder: '09XX XXX XXXX',
    prefillFrom: 'mobileNumber',
    halfWidth: true,
  },
  {
    key: 'remittanceOption',
    label: 'Remittance Option',
    type: 'select',
    required: true,
    options: [...REMITTANCE_OPTIONS],
    halfWidth: true,
  },
  {
    key: 'remittanceDetails',
    label: 'Account Name & Number / Recipient Details',
    type: 'text',
    required: true,
    placeholder: 'Bank name & account no., e-wallet number, or receiver name (never enter PIN/CVV/OTP)',
    showWhenFieldNotEquals: { field: 'remittanceOption', value: OVER_THE_COUNTER_OPTION },
  },
  {
    key: 'pickupBranch',
    label: 'Preferred QPSTEMPC Branch for Pickup',
    type: 'select',
    required: false,
    options: ['Lucena Main Office', 'Tayabas', 'Sariaya', 'Pagbilao', 'Candelaria', 'Gumaca'],
  },
];

export const INQUIRY_SUBCATEGORIES_BY_SLUG: Record<string, InquirySubcategoryDef[]> = {
  collection: [
    {
      slug: 'excess-payment-refund',
      name: 'Excess Payment Refund (Sukli)',
      shortDescription: 'Request refund of excess salary deductions or overpayments (sukli).',
      cardTitle: 'Excess Payment Refund (Sukli) Request Card',
      cardSubtitle: 'Provide your member and payout details so our Collection team can verify and release your refund faster.',
      securityNote: 'Only provide account name/number or e-wallet number for receiving funds. Never share ATM PINs, CVVs, or OTPs.',
      fields: [
        ...REMITTANCE_CARD_BASE_FIELDS.filter((f) => f.key !== 'pickupBranch'),
        {
          key: 'payrollPeriod',
          label: 'Applicable Payroll Month / Period (Optional)',
          type: 'text',
          required: false,
          placeholder: 'e.g., March 2026 payroll deduction',
        },
      ],
      allowAttachment: true,
      attachmentLabel: 'Supporting Payslip or Deduction Notice (Optional)',
      attachmentHint: 'Attach a photo or PDF of your payslip if available to speed up reconciliation.',
      messageOptional: true,
      messagePlaceholder: 'Optional notes (e.g., preferred branch if picking up over-the-counter or specific deduction details).',
    },
    {
      slug: 'withdrawal',
      name: 'Withdrawal',
      shortDescription: 'Request savings, share capital, or deposit withdrawal and remittance.',
      cardTitle: 'Withdrawal & Remittance Request Card',
      cardSubtitle: 'Complete your contact and remittance details for processing by Collection.',
      securityNote: 'Never share ATM PINs, CVVs, banking passwords, or OTP codes.',
      fields: [
        ...REMITTANCE_CARD_BASE_FIELDS.filter((f) => f.key !== 'pickupBranch'),
        {
          key: 'withdrawalSource',
          label: 'Withdrawal Source',
          type: 'select',
          required: true,
          options: ['Savings Deposit', 'Share Capital', 'Time Deposit', 'Special Deposit'],
          halfWidth: true,
        },
        {
          key: 'requestedAmount',
          label: 'Requested Amount (₱)',
          type: 'text',
          required: true,
          placeholder: 'e.g., 5,000',
          halfWidth: true,
        },
      ],
      allowAttachment: true,
      attachmentLabel: 'Valid ID or Passbook Photo (Optional)',
      attachmentHint: 'You may attach a clear JPG, PNG, or PDF copy of your valid ID or passbook page.',
      messageOptional: true,
      messagePlaceholder: 'Optional notes (e.g., preferred branch for pickup or target release date).',
    },
    {
      slug: 'share-capital',
      name: 'Share Capital',
      shortDescription: 'Share capital balance, certificates, dividends, and build-up updates.',
      cardTitle: 'Share Capital Inquiry Details',
      fields: [
        {
          key: 'fullName',
          label: 'Full Name',
          type: 'text',
          required: true,
          prefillFrom: 'fullName',
          halfWidth: true,
        },
        {
          key: 'employeeNumber',
          label: 'Employee Number',
          type: 'text',
          required: true,
          placeholder: 'DepEd / Agency Employee No.',
          prefillFrom: 'employeeNumber',
          halfWidth: true,
        },
        {
          key: 'requestType',
          label: 'Type of Request',
          type: 'select',
          required: true,
          options: [
            'Current Share Capital Balance',
            'Share Capital Certificate',
            'Dividend & Patronage Refund Inquiry',
            'Capital Build-Up / Contribution Update',
          ],
        },
      ],
      allowAttachment: true,
      attachmentLabel: 'Supporting Document (Optional)',
      attachmentHint: 'Optional JPG, PNG, or PDF attachment.',
      messageOptional: true,
      messagePlaceholder: 'Any additional details regarding your share capital inquiry.',
    },
    {
      slug: 'savings',
      name: 'Savings',
      shortDescription: 'Savings balance check, passbook update, interest, or account queries.',
      cardTitle: 'Savings Account Inquiry Details',
      fields: [
        {
          key: 'fullName',
          label: 'Full Name',
          type: 'text',
          required: true,
          prefillFrom: 'fullName',
          halfWidth: true,
        },
        {
          key: 'employeeNumber',
          label: 'Employee Number',
          type: 'text',
          required: true,
          placeholder: 'DepEd / Agency Employee No.',
          prefillFrom: 'employeeNumber',
          halfWidth: true,
        },
        {
          key: 'requestType',
          label: 'Savings Concern',
          type: 'select',
          required: true,
          options: [
            'Savings Balance Inquiry',
            'Passbook Update / Reconciliation',
            'Interest Credit Inquiry',
            'New Savings Account / Reactivation',
          ],
        },
      ],
      allowAttachment: true,
      attachmentLabel: 'Passbook / Receipt Photo (Optional)',
      attachmentHint: 'Optional JPG, PNG, or PDF copy.',
      messageOptional: true,
      messagePlaceholder: 'Add any helpful context about your savings account inquiry.',
    },
    {
      slug: 'payments',
      name: 'Payments',
      shortDescription: 'Confirm loan payments, salary deductions, or submit payment receipts.',
      cardTitle: 'Payment Verification Details',
      fields: [
        {
          key: 'fullName',
          label: 'Full Name',
          type: 'text',
          required: true,
          prefillFrom: 'fullName',
          halfWidth: true,
        },
        {
          key: 'employeeNumber',
          label: 'Employee Number',
          type: 'text',
          required: true,
          placeholder: 'DepEd / Agency Employee No.',
          prefillFrom: 'employeeNumber',
          halfWidth: true,
        },
        {
          key: 'paymentChannel',
          label: 'Payment Channel',
          type: 'select',
          required: true,
          options: [
            'Salary Deduction (APDS)',
            'Bank Deposit / Online Transfer',
            'GCash / Maya',
            'Over-the-Counter (Branch)',
            'Post-Dated Check (PDC)',
          ],
          halfWidth: true,
        },
        {
          key: 'amountPaid',
          label: 'Amount Paid (₱)',
          type: 'text',
          required: false,
          placeholder: 'e.g., 3,500',
          halfWidth: true,
        },
        {
          key: 'paymentDate',
          label: 'Payment Date (Optional)',
          type: 'date',
          required: false,
          halfWidth: true,
        },
        {
          key: 'referenceNumber',
          label: 'Reference / OR Number (Optional)',
          type: 'text',
          required: false,
          placeholder: 'Deposit slip, OR, or transaction ref no.',
          halfWidth: true,
        },
      ],
      allowAttachment: true,
      attachmentLabel: 'Proof of Payment / Deposit Slip (Recommended)',
      attachmentHint: 'Upload a clear photo or PDF of your payment receipt or transfer confirmation.',
      messageOptional: true,
      messagePlaceholder: 'Specify which loan or account this payment should be applied to.',
    },
    {
      slug: 'loan-balance',
      name: 'Loan Balance',
      shortDescription: 'Check remaining loan balance, payoff amount, or Statement of Account.',
      cardTitle: 'Loan Balance & SOA Request',
      fields: [
        {
          key: 'fullName',
          label: 'Full Name',
          type: 'text',
          required: true,
          prefillFrom: 'fullName',
          halfWidth: true,
        },
        {
          key: 'employeeNumber',
          label: 'Employee Number',
          type: 'text',
          required: true,
          placeholder: 'DepEd / Agency Employee No.',
          prefillFrom: 'employeeNumber',
          halfWidth: true,
        },
        {
          key: 'loanType',
          label: 'Loan Product',
          type: 'select',
          required: true,
          options: [
            'All Active Loans',
            'Regular Loan - APDS',
            'Regular Loan - VSATM',
            'Regular Loan - PDC',
            'Share Capital Loan',
            'Emergency / Fast Loan',
            'Bonus / Seasonal Loan',
          ],
          halfWidth: true,
        },
        {
          key: 'purpose',
          label: 'Request Type',
          type: 'select',
          required: true,
          options: [
            'Current Remaining Balance',
            'Full Payoff Computation',
            'Statement of Account (SOA)',
            'Deduction Clarification',
          ],
          halfWidth: true,
        },
      ],
      messageOptional: true,
      messagePlaceholder: 'Optional notes or target payoff date.',
    },
    {
      slug: 'atm-card',
      name: 'ATM Card',
      shortDescription: 'ATM card release, replacement, captured card, or payroll account updates.',
      cardTitle: 'ATM Card Concern Details',
      securityNote: 'SECURITY WARNING: Never send your ATM PIN, 3-digit CVV, or online banking password.',
      fields: [
        {
          key: 'fullName',
          label: 'Full Name',
          type: 'text',
          required: true,
          prefillFrom: 'fullName',
          halfWidth: true,
        },
        {
          key: 'employeeNumber',
          label: 'Employee Number',
          type: 'text',
          required: true,
          placeholder: 'DepEd / Agency Employee No.',
          prefillFrom: 'employeeNumber',
          halfWidth: true,
        },
        {
          key: 'contactNumber',
          label: 'Contact Number',
          type: 'tel',
          required: true,
          prefillFrom: 'mobileNumber',
          halfWidth: true,
        },
        {
          key: 'concernType',
          label: 'ATM Card Concern',
          type: 'select',
          required: true,
          options: [
            'ATM Card Release / Pickup Status',
            'Damaged / Expired Card Replacement',
            'Captured / Retained Card Assistance',
            'Payroll ATM Account Update',
            'Other ATM Concern',
          ],
          halfWidth: true,
        },
      ],
      messageOptional: true,
      messagePlaceholder: 'Share helpful context (such as branch or date) without including any PIN or card security code.',
    },
    {
      slug: 'special-benefits',
      name: 'Special Benefits',
      shortDescription: 'Medical, hospitalization, mortuary, retirement, calamity, or special claims.',
      cardTitle: 'Special Benefits Inquiry Card',
      fields: [
        {
          key: 'fullName',
          label: 'Full Name',
          type: 'text',
          required: true,
          prefillFrom: 'fullName',
          halfWidth: true,
        },
        {
          key: 'employeeNumber',
          label: 'Employee Number',
          type: 'text',
          required: true,
          placeholder: 'DepEd / Agency Employee No.',
          prefillFrom: 'employeeNumber',
          halfWidth: true,
        },
        {
          key: 'contactNumber',
          label: 'Contact Number',
          type: 'tel',
          required: true,
          prefillFrom: 'mobileNumber',
          halfWidth: true,
        },
        {
          key: 'benefitType',
          label: 'Benefit Type',
          type: 'select',
          required: true,
          options: [
            'Medical / Hospitalization Assistance',
            'Mortuary / Bereavement Benefit',
            'Retirement Benefit',
            'Calamity Assistance',
            'Educational Assistance',
            'Other Special Benefit',
          ],
          halfWidth: true,
        },
      ],
      allowAttachment: true,
      attachmentLabel: 'Supporting Benefit Documents (Optional)',
      attachmentHint: 'Attach clear JPG, PNG, or PDF supporting documents if ready.',
      messageOptional: true,
      messagePlaceholder: 'Briefly explain your inquiry or claim status question.',
    },
  ],

  loans: [
    {
      slug: 'loan-assessment',
      name: 'Loan Assessment',
      shortDescription: 'Request an official loanable amount quotation & net proceeds computation.',
      cardTitle: 'Loan Assessment Request & Latest Payslip',
      cardSubtitle: 'Attach your latest payslip so our Loans officer can compute your exact loanable amount and net proceeds.',
      fields: [
        {
          key: 'fullName',
          label: 'Full Name',
          type: 'text',
          required: true,
          prefillFrom: 'fullName',
          halfWidth: true,
        },
        {
          key: 'employeeNumber',
          label: 'Employee Number',
          type: 'text',
          required: true,
          placeholder: 'DepEd / Agency Employee No.',
          halfWidth: true,
        },
        {
          key: 'preferredLoanType',
          label: 'Preferred Loan Product (Optional)',
          type: 'select',
          required: false,
          options: [
            'Not sure — please recommend',
            'Regular Loan - VSATM',
            'Regular Loan - APDS',
            'Regular Loan - PDC',
            'Share Capital Loan',
            'Emergency Loan',
            'Fast Loan',
            'Bonus / Seasonal Loan',
            'Housing / Car / Motorcycle Loan',
          ],
          halfWidth: true,
        },
        {
          key: 'desiredAmount',
          label: 'Target Loan Amount (₱, Optional)',
          type: 'text',
          required: false,
          placeholder: 'e.g., 150,000 or Maximum possible',
          halfWidth: true,
        },
      ],
      requiresAttachment: true,
      allowAttachment: true,
      attachmentLabel: 'Latest Payslip (Required)',
      attachmentHint: 'Upload a clear photo or PDF of your latest payslip (JPG, PNG, or PDF, up to 10 MB).',
      messageOptional: true,
      messagePlaceholder: 'Optional notes (e.g., desired repayment term, renewal preference, or urgency).',
    },
    {
      slug: 'loan-application-status',
      name: 'Loan Application & Release Status',
      shortDescription: 'Follow up on a submitted loan application, approval, or check/ATM release.',
      cardTitle: 'Application Follow-Up Details',
      fields: [
        {
          key: 'fullName',
          label: 'Full Name',
          type: 'text',
          required: true,
          prefillFrom: 'fullName',
          halfWidth: true,
        },
        {
          key: 'employeeNumber',
          label: 'Employee Number',
          type: 'text',
          required: true,
          placeholder: 'DepEd / Agency Employee No.',
          halfWidth: true,
        },
        {
          key: 'loanType',
          label: 'Loan Product Applied For',
          type: 'text',
          required: false,
          placeholder: 'e.g., Regular Loan - VSATM',
          halfWidth: true,
        },
        {
          key: 'dateApplied',
          label: 'Date Submitted (Optional)',
          type: 'date',
          required: false,
          halfWidth: true,
        },
      ],
      allowAttachment: true,
      attachmentLabel: 'Additional Supporting Document (Optional)',
      attachmentHint: 'Attach any pending requirement requested by Loans.',
      messageOptional: true,
      messagePlaceholder: 'Include your branch or any follow-up question about your application.',
    },
    {
      slug: 'loan-renewal',
      name: 'Loan Renewal / Restructuring',
      shortDescription: 'Inquire about renewing an existing loan or adjusting repayment terms.',
      cardTitle: 'Loan Renewal / Restructuring Details',
      fields: [
        {
          key: 'fullName',
          label: 'Full Name',
          type: 'text',
          required: true,
          prefillFrom: 'fullName',
          halfWidth: true,
        },
        {
          key: 'employeeNumber',
          label: 'Employee Number',
          type: 'text',
          required: true,
          placeholder: 'DepEd / Agency Employee No.',
          halfWidth: true,
        },
        {
          key: 'existingLoanType',
          label: 'Existing Loan Product',
          type: 'text',
          required: false,
          placeholder: 'e.g., Regular Loan - APDS',
          halfWidth: true,
        },
        {
          key: 'desiredAmount',
          label: 'Target Renewal Amount (₱, Optional)',
          type: 'text',
          required: false,
          placeholder: 'e.g., 200,000',
          halfWidth: true,
        },
      ],
      allowAttachment: true,
      attachmentLabel: 'Latest Payslip (Recommended)',
      attachmentHint: 'Attaching your latest payslip helps Loans assess your renewal immediately.',
      messageOptional: true,
      messagePlaceholder: 'Share any details about your renewal or restructuring request.',
    },
    {
      slug: 'loan-requirements',
      name: 'Loan Requirements & Eligibility',
      shortDescription: 'Ask about documentary requirements, qualifications, or co-maker rules.',
      fields: [],
      allowAttachment: true,
      attachmentLabel: 'Supporting File (Optional)',
      messageOptional: false,
      messagePlaceholder: 'Ask your question about loan eligibility, requirements, or co-makers.',
    },
  ],

  membership: [
    {
      slug: 'membership-verification',
      name: 'Membership Verification / Activation',
      shortDescription: 'Follow up on portal verification, member number lookup, or account activation.',
      cardTitle: 'Membership Verification Details',
      fields: [
        {
          key: 'fullName',
          label: 'Full Name',
          type: 'text',
          required: true,
          prefillFrom: 'fullName',
          halfWidth: true,
        },
        {
          key: 'employeeNumber',
          label: 'Employee / Member Number',
          type: 'text',
          required: true,
          prefillFrom: 'membershipNumber',
          placeholder: 'Employee or Cooperative Member No.',
          halfWidth: true,
        },
        {
          key: 'branchOrOffice',
          label: 'School / Office / Branch',
          type: 'text',
          required: false,
          prefillFrom: 'branchOrOffice',
          placeholder: 'e.g., Lucena City / School Name',
        },
      ],
      allowAttachment: true,
      attachmentLabel: 'Valid School / Government ID (Optional)',
      attachmentHint: 'Attach a clear photo of your valid ID if requested for verification.',
      messageOptional: true,
      messagePlaceholder: 'Any additional details regarding your membership verification.',
    },
    {
      slug: 'member-record-update',
      name: 'Update Personal / Beneficiary Record',
      shortDescription: 'Update contact details, address, civil status, school station, or beneficiaries.',
      cardTitle: 'Member Record Update Request',
      fields: [
        {
          key: 'fullName',
          label: 'Full Name',
          type: 'text',
          required: true,
          prefillFrom: 'fullName',
          halfWidth: true,
        },
        {
          key: 'employeeNumber',
          label: 'Employee / Member Number',
          type: 'text',
          required: true,
          prefillFrom: 'membershipNumber',
          halfWidth: true,
        },
        {
          key: 'fieldToUpdate',
          label: 'Information to Update',
          type: 'select',
          required: true,
          options: [
            'Mobile Number / Email Address',
            'Home Address',
            'School / Office Assignment',
            'Beneficiary Information',
            'Name / Civil Status Change',
          ],
        },
      ],
      allowAttachment: true,
      attachmentLabel: 'Supporting Proof / ID (Optional)',
      messageOptional: false,
      messagePlaceholder: 'Specify the updated details you would like recorded on your membership profile.',
    },
    {
      slug: 'certificate-good-standing',
      name: 'Certificate of Membership / Good Standing',
      shortDescription: 'Request official cooperative membership certificate or ID issuance.',
      cardTitle: 'Certificate / ID Request',
      fields: [
        {
          key: 'fullName',
          label: 'Full Name',
          type: 'text',
          required: true,
          prefillFrom: 'fullName',
          halfWidth: true,
        },
        {
          key: 'employeeNumber',
          label: 'Employee / Member Number',
          type: 'text',
          required: true,
          prefillFrom: 'membershipNumber',
          halfWidth: true,
        },
        {
          key: 'purpose',
          label: 'Document Requested & Purpose',
          type: 'select',
          required: true,
          options: [
            'Certificate of Membership',
            'Certificate of Good Standing',
            'Cooperative Member ID Issuance / Replacement',
          ],
        },
      ],
      messageOptional: true,
      messagePlaceholder: 'Indicate your preferred branch for pickup or target date needed.',
    },
    {
      slug: 'new-membership',
      name: 'New Membership / Orientation',
      shortDescription: 'Requirements and schedule for joining QPSTEMPC or attending PMES.',
      fields: [],
      messageOptional: false,
      messagePlaceholder: 'Ask about new membership requirements, PMES orientation schedule, or branch enrollment.',
    },
  ],

  dormitel: [
    {
      slug: 'room-reservation',
      name: 'Room Reservation & Availability',
      shortDescription: 'Check room availability, rates, and request a Dormitel booking.',
      cardTitle: 'Dormitel Reservation Request',
      fields: [
        {
          key: 'fullName',
          label: 'Guest / Member Full Name',
          type: 'text',
          required: true,
          prefillFrom: 'fullName',
          halfWidth: true,
        },
        {
          key: 'contactNumber',
          label: 'Contact Number',
          type: 'tel',
          required: true,
          prefillFrom: 'mobileNumber',
          halfWidth: true,
        },
        {
          key: 'checkInDate',
          label: 'Check-In Date',
          type: 'date',
          required: true,
          halfWidth: true,
        },
        {
          key: 'checkOutDate',
          label: 'Check-Out Date',
          type: 'date',
          required: true,
          halfWidth: true,
        },
        {
          key: 'guestCount',
          label: 'Number of Guests',
          type: 'text',
          required: true,
          placeholder: 'e.g., 2 guests',
          halfWidth: true,
        },
        {
          key: 'roomPreference',
          label: 'Room Preference (Optional)',
          type: 'select',
          required: false,
          options: ['Standard Single', 'Twin / Double Room', 'Family / Group Room', 'Function / Conference Room'],
          halfWidth: true,
        },
      ],
      messageOptional: true,
      messagePlaceholder: 'Optional notes (arrival time, special requests, or member discount inquiry).',
    },
    {
      slug: 'booking-modification',
      name: 'Booking Modification / Cancellation',
      shortDescription: 'Reschedule, update, or cancel an existing Dormitel reservation.',
      cardTitle: 'Booking Update Details',
      fields: [
        {
          key: 'fullName',
          label: 'Full Name',
          type: 'text',
          required: true,
          prefillFrom: 'fullName',
          halfWidth: true,
        },
        {
          key: 'contactNumber',
          label: 'Contact Number',
          type: 'tel',
          required: true,
          prefillFrom: 'mobileNumber',
          halfWidth: true,
        },
        {
          key: 'bookingReference',
          label: 'Original Stay Date / Reference',
          type: 'text',
          required: true,
          placeholder: 'e.g., April 10–12 booking',
        },
      ],
      messageOptional: false,
      messagePlaceholder: 'Let us know the new dates or changes you need.',
    },
    {
      slug: 'dormitel-billing',
      name: 'Dormitel Rates, Billing & Facility Support',
      shortDescription: 'Ask about room rates, receipts, amenities, or stay concerns.',
      fields: [],
      allowAttachment: true,
      attachmentLabel: 'Receipt / Photo (Optional)',
      messageOptional: false,
      messagePlaceholder: 'Write your question about Dormitel rates, billing, or facilities.',
    },
  ],

  webtech: [
    {
      slug: 'portal-access-issue',
      name: 'Portal Login / Account Access',
      shortDescription: 'Help with OTP delivery, login issues, MFA, or account access.',
      cardTitle: 'Portal Access Details',
      fields: [
        {
          key: 'contactNumber',
          label: 'Registered Mobile Number',
          type: 'tel',
          required: true,
          prefillFrom: 'mobileNumber',
          halfWidth: true,
        },
        {
          key: 'deviceBrowser',
          label: 'Device / Browser Used (Optional)',
          type: 'text',
          required: false,
          placeholder: 'e.g., Android Chrome, iPhone Safari',
          halfWidth: true,
        },
      ],
      allowAttachment: true,
      attachmentLabel: 'Screenshot of Error (Optional)',
      attachmentHint: 'Upload a screenshot (hide passwords and OTP codes before uploading).',
      messageOptional: false,
      messagePlaceholder: 'Describe the login or access issue you encountered.',
    },
    {
      slug: 'technical-bug',
      name: 'Report Technical Error / Bug',
      shortDescription: 'Report a broken button, upload error, or portal display problem.',
      fields: [
        {
          key: 'affectedFeature',
          label: 'Portal Page / Feature',
          type: 'text',
          required: false,
          placeholder: 'e.g., Messages, Document Upload, Profile',
        },
      ],
      allowAttachment: true,
      attachmentLabel: 'Screenshot of Issue (Optional)',
      messageOptional: false,
      messagePlaceholder: 'Tell us what happened and what you expected to see.',
    },
  ],

  'general-inquiries': [
    {
      slug: 'branch-hours-locations',
      name: 'Branch Hours & Office Locations',
      shortDescription: 'Operating hours, satellite office addresses, and contact numbers.',
      fields: [],
      messageOptional: false,
      messagePlaceholder: 'Ask about branch office hours, schedules, or locations.',
    },
    {
      slug: 'cooperative-programs',
      name: 'General Assembly & Cooperative Programs',
      shortDescription: 'Questions about announcements, schedules, and member events.',
      fields: [],
      messageOptional: false,
      messagePlaceholder: 'Write your question about cooperative events or programs.',
    },
    {
      slug: 'other-general',
      name: 'Other Cooperative Concern',
      shortDescription: 'Any other question not listed under specific service topics.',
      fields: [],
      allowAttachment: true,
      attachmentLabel: 'Supporting File (Optional)',
      allowCustomSubject: true,
      messageOptional: false,
      messagePlaceholder: 'Describe how our cooperative team can assist you.',
    },
  ],
};

const FALLBACK_SUBCATEGORIES: InquirySubcategoryDef[] = [
  {
    slug: 'general-concern',
    name: 'General Inquiry',
    shortDescription: 'Submit a question or request to this department.',
    fields: [],
    allowAttachment: true,
    attachmentLabel: 'Supporting File (Optional)',
    allowCustomSubject: true,
    messageOptional: false,
    messagePlaceholder: 'Write your concern clearly.',
  },
];

export function getSubcategoriesForCategory(categorySlug: string): InquirySubcategoryDef[] {
  const normalized = (categorySlug || '').trim().toLowerCase();
  return INQUIRY_SUBCATEGORIES_BY_SLUG[normalized] ?? FALLBACK_SUBCATEGORIES;
}

export function getSubcategoryBySlug(
  categorySlug: string,
  subcategorySlug: string | undefined | null
): InquirySubcategoryDef | null {
  if (!subcategorySlug) return null;
  const list = getSubcategoriesForCategory(categorySlug);
  return list.find((s) => s.slug === subcategorySlug.trim().toLowerCase()) ?? null;
}

export function isFieldVisible(
  field: InquiryIntakeFieldDef,
  values: Record<string, string>
): boolean {
  if (!field.showWhenFieldNotEquals) return true;
  const current = (values[field.showWhenFieldNotEquals.field] || '').trim();
  if (!current) return false;
  return current !== field.showWhenFieldNotEquals.value;
}

export function buildAutoSubject(
  categoryName: string,
  subcategory: InquirySubcategoryDef,
  intakeValues: Record<string, string>,
  customSubject?: string
): string {
  const trimmedCustom = (customSubject || '').trim();
  if (trimmedCustom.length >= 3) {
    return trimmedCustom.slice(0, 200);
  }
  const loanPref = (intakeValues.preferredLoanType || '').trim();
  if (subcategory.slug === 'loan-assessment' && loanPref && loanPref !== 'Not sure — please recommend') {
    return `${subcategory.name} — ${loanPref}`.slice(0, 200);
  }
  const withdrawalSrc = (intakeValues.withdrawalSource || '').trim();
  if (subcategory.slug === 'withdrawal' && withdrawalSrc) {
    return `Withdrawal Request — ${withdrawalSrc}`.slice(0, 200);
  }
  const benefitType = (intakeValues.benefitType || '').trim();
  if (subcategory.slug === 'special-benefits' && benefitType) {
    return `Special Benefits — ${benefitType}`.slice(0, 200);
  }
  if (subcategory.slug === 'general-concern') {
    return `${categoryName} Inquiry`.slice(0, 200);
  }
  return subcategory.name.slice(0, 200);
}

export function formatOpeningMessageWithIntake(
  subcategory: InquirySubcategoryDef | null,
  intakeValues: Record<string, string>,
  freeTextMessage: string,
  uploadedFileNames: string[] = []
): string {
  const lines: string[] = [];

  if (subcategory) {
    const filledFields: Array<{ label: string; value: string }> = [];
    for (const field of subcategory.fields) {
      if (!isFieldVisible(field, intakeValues)) continue;
      const val = (intakeValues[field.key] || '').trim();
      if (val) {
        filledFields.push({ label: field.label, value: val });
      }
    }

    if (filledFields.length > 0 || uploadedFileNames.length > 0) {
      lines.push(`[${subcategory.cardTitle || subcategory.name}]`);
      for (const item of filledFields) {
        lines.push(`• ${item.label}: ${item.value}`);
      }
      if (uploadedFileNames.length > 0) {
        lines.push(`• Attached File${uploadedFileNames.length > 1 ? 's' : ''}: ${uploadedFileNames.join(', ')}`);
      }
    }
  }

  const cleanMessage = freeTextMessage.trim();
  if (cleanMessage) {
    if (lines.length > 0) {
      lines.push('');
      lines.push('Additional Notes:');
    }
    lines.push(cleanMessage);
  } else if (lines.length === 0 && subcategory) {
    lines.push(`Submitted ${subcategory.name} request.`);
  }

  return lines.join('\n').slice(0, 5000);
}

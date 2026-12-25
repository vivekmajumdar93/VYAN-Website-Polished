// Preset subjects for the Contact form. "Other" lets the visitor type their own.
export const CONTACT_SUBJECTS = [
  'General enquiry',
  'Product demo or request',
  'Technical support',
  'Partnership or collaboration',
  'Media and press',
  'Careers',
  'Data or privacy request',
  'Other',
] as const;

export type ContactSubject = (typeof CONTACT_SUBJECTS)[number];
export const OTHER_SUBJECT: ContactSubject = 'Other';

// One-line descriptions shown beside each choice, in the style of the Saṅkalpa form.
export const CONTACT_SUBJECT_HINTS: Record<ContactSubject, string> = {
  'General enquiry': 'A question about VYAN, or simply to say hello.',
  'Product demo or request': 'I would like to see a VYAN product in action.',
  'Technical support': 'Something is not working as I expect.',
  'Partnership or collaboration': 'I would like us to build or work together.',
  'Media and press': 'I am writing about VYAN.',
  'Careers': 'I am interested in working with VYAN.',
  'Data or privacy request': 'I want to access, correct or delete my data.',
  'Other': 'None of these fit — I will write the subject myself.',
};

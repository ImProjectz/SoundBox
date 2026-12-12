// Donation settings for the Soundbox page. Edit this file on GitHub (pencil icon),
// fill in what you want to offer, and commit. Leave a value empty ('') to hide that option.
// Everything here is shown publicly on the page.
window.SOUNDBOX_DONATE = {
  // Stripe Payment Link (stripe.com → Payment Links → "Customers choose what to pay").
  // Looks like https://buy.stripe.com/...
  stripe: '',

  // Bank transfer (SEPA, euro). The page shows your IBAN with a QR code that
  // banking apps can scan to fill in the transfer.
  iban: '',          // e.g. 'BE00 0000 0000 0000'
  name: '',          // account holder, exactly as on the bank account
  bic: '',           // optional
  reference: 'Soundbox donation',
  amounts: [3, 5, 10, 25], // suggested amounts in euro for the QR code
};

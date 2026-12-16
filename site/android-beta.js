const form = document.getElementById('registration');
const result = document.getElementById('result');
const firstName = document.getElementById('first-name');
const email = document.getElementById('email');
const website = document.getElementById('website');
const submit = form.querySelector('button');

function setPending(pending) {
  submit.disabled = pending;
  firstName.readOnly = pending;
  email.readOnly = pending;
}

firstName.addEventListener('input', () => firstName.setCustomValidity(''));
form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (submit.disabled) return;
  if (!/\p{L}/u.test(firstName.value)) {
    firstName.setCustomValidity('Enter your first name.');
    firstName.reportValidity();
    return;
  }

  const body = JSON.stringify({
    name: firstName.value.trim(),
    email: email.value.trim(),
    website: website.value,
  });
  setPending(true);
  result.textContent = 'Registering your interest…';
  try {
    const response = await fetch(form.dataset.endpoint, {
      method: 'POST',
      body,
      headers: { 'Content-Type': 'application/json' },
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
    });
    if (response.status === 204) {
      form.reset();
      form.hidden = true;
      result.textContent =
        'Thanks for volunteering! Look out for an invitation with a link to join the test on Google Play.';
    } else if (response.status === 400) {
      result.textContent =
        'Check your first name and Google Play email address and try again.';
    } else if (response.status === 429) {
      result.textContent =
        'Too many attempts. Please wait a minute and try again.';
    } else {
      throw new Error();
    }
  } catch {
    result.textContent =
      'We couldn’t confirm your registration. Please try again.';
  } finally {
    setPending(false);
    result.focus();
  }
});
form.hidden = false;

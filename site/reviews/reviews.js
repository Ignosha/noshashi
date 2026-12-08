// Publish only reviewed entries with permission. Store approved portraits locally.
const publishedReviews = [];
const element = (tag, text) => {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
};
for (const review of publishedReviews) {
  const card = document.createElement('article');
  card.className = 'review';
  const avatar = element('span', review.name.charAt(0));
  avatar.className = 'avatar';
  avatar.setAttribute('aria-hidden', 'true');
  card.append(avatar);
  if (review.photo) {
    const photo = document.createElement('img');
    photo.alt = '';
    photo.src = review.photo;
    photo.addEventListener('load', () => avatar.replaceWith(photo));
  }
  card.append(element('strong', [review.name, review.org].filter(Boolean).join(' · ')));
  const stars = element('p', '★'.repeat(review.rating) + '☆'.repeat(5 - review.rating));
  stars.className = 'rating';
  stars.setAttribute('aria-label', review.rating + ' out of 5 stars');
  card.append(stars, element('blockquote', review.feedback));
  document.querySelector('#published').append(card);
}
if (publishedReviews.length) {
  const mean = publishedReviews.reduce((sum, item) => sum + item.rating, 0) / publishedReviews.length;
  document.querySelector('#review-count').textContent = mean.toFixed(1) + ' / 5 · ' + publishedReviews.length + ' published';
}
const form = document.querySelector('#review-form');
const inputs = [...form.querySelectorAll('[name=rating]')];
function paintStars() {
  const selected = Number(form.elements.rating.value);
  inputs.forEach(input => input.parentElement.classList.toggle('lit', Number(input.value) <= selected));
}
form.addEventListener('change', paintStars);
const opened = Date.now();
form.addEventListener('submit', async event => {
  event.preventDefault();
  const button = form.querySelector('button');
  if (button.disabled) return;
  const status = document.querySelector('#status');
  const data = new FormData(form);
  const feedback = data.get('feedback').trim();
  if (feedback.length < 12) {
    status.textContent = 'Please write at least 12 characters about your experience.';
    return;
  }
  const publish = data.has('publish');
  const lines = ['Rating: ' + data.get('rating') + '/5', 'Permission to publish supplied details: ' + (publish ? 'yes' : 'no'), feedback];
  if (publish && data.get('portrait')) lines.push('Proposed portrait: ' + data.get('portrait'));
  button.disabled = true;
  status.textContent = 'Sending…';
  try {
    const response = await fetch('/api/contact', {
      method: 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({topic:'feedback', subject:'Product review', name:data.get('name'), org:data.get('org'), message:lines.join('\n'), company_website:data.get('company_website'), elapsed:Date.now()-opened})
    });
    const result = await response.json();
    if (!response.ok || !result.ok || result.delivered === 'accepted') throw new Error(result.error || 'Please try again in a moment.');
    form.reset();
    paintStars();
    status.textContent = publish ? 'Thank you. Your review was sent for publication review.' : 'Thank you. Your feedback was sent privately.';
  } catch (error) {
    status.textContent = 'Feedback could not be sent. ' + (error.message || 'Please try again.');
  } finally {
    button.disabled = false;
  }
});

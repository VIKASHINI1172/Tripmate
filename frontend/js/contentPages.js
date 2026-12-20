import { api } from './api.js';
import { escapeHtml } from './calculations.js';

const FAQ_ITEMS = [
  {
    q: 'What is TripMate?',
    a: 'TripMate is a group trip expense splitter designed to track shared expenses, split bills accurately in integer paise, calculate itemized restaurant GST, and simplify repayments into the fewest possible transfers.',
  },
  {
    q: 'How do I create a trip?',
    a: 'Click "Create a Trip" on the homepage or inside your dashboard. Sign in or create an account if prompted, enter the trip name, destination, dates, and currency, optionally add your friends, and save to open your trip dashboard.',
  },
  {
    q: 'How do I invite friends?',
    a: 'Open a trip and go to People & Settings. Search for registered friends using their unique Account ID (such as USR-K8P492) to send an in-app invitation, or share the trip’s Trip Code (such as TM-7K4P2M) with friends who need to join.',
  },
  {
    q: 'What is a Trip Code?',
    a: 'A Trip Code is a unique 6-character code prefixed with TM- that identifies a specific trip. It is separate from your personal Account ID (USR-XXXXXX) and can be used to open or join that trip.',
  },
  {
    q: 'How do I join an existing trip?',
    a: 'Click "Join a Trip" on the homepage or enter the Trip Code in the code input box and select "Open Trip". You can also accept an incoming trip invitation directly from your Account page or the notifications bell icon.',
  },
  {
    q: 'Can I add participants without accounts?',
    a: 'Yes. Inside any trip’s People & Settings tab, you can manually add friends who do not have a TripMate account (along with an optional UPI ID) so their expenses, shares, and settlements are tracked alongside everyone else.',
  },
  {
    q: 'What is the difference between equal and subset splitting?',
    a: 'Equal splitting divides an expense across all participants in the trip. Subset splitting divides an expense equally only among the specific participants you select for that bill—useful when only some friends shared a cab, meal, or activity.',
  },
  {
    q: 'How are itemized bills and GST calculated?',
    a: 'With the Itemized GST builder, you add individual food items with their base price, select the GST rate for each item, and assign each item to the friends who ordered it. TripMate splits each item’s base price and GST strictly among the assigned diners down to the exact paisa.',
  },
  {
    q: 'How does minimum-transfer settlement work?',
    a: 'TripMate computes each participant’s net balance (total paid minus actual share minus any recorded repayments), pairs equal opposite balances first, and matches the largest remaining creditor with the largest debtor to minimize the total number of transfers needed to settle up.',
  },
  {
    q: 'How do I receive notifications?',
    a: 'When signed in, check the bell icon in the header to view in-app notifications for trip invitations, accepted/declined/cancelled invites, new or edited expenses, deleted expenses, settlement payments, and payment reminders.',
  },
  {
    q: 'How do trip invitations work?',
    a: 'Sending an invitation to a friend’s Account ID creates a pending request and notifies them inside the app. Until they accept, they cannot access the trip. Accepting adds them as an official participant on the shared trip with full dashboard access; declining notifies the inviter without adding them. Inviters or trip owners can cancel pending invitations anytime.',
  },
];

const FEEDBACK_CATEGORIES = [
  'Bug Report',
  'Feature Suggestion',
  'General Feedback',
  'Other',
];

export function renderFaqPage() {
  const container = document.getElementById('page-faq-content');
  if (!container) return;

  container.innerHTML = `
    <div class="content-page-shell">
      <div class="content-page-header">
        <p class="section-kicker">Support</p>
        <h1 class="page-title">Frequently Asked Questions</h1>
        <p class="page-lead">Quick answers about creating trips, inviting friends, splitting bills, itemized GST, and settlements in TripMate.</p>
      </div>

      <div class="faq-list">
        ${FAQ_ITEMS.map(
          (item, index) => `
          <details class="faq-item" ${index === 0 ? 'open' : ''}>
            <summary class="faq-question">
              <span>${escapeHtml(item.q)}</span>
              <i data-lucide="chevron-down" class="faq-chevron" aria-hidden="true"></i>
            </summary>
            <div class="faq-answer">
              <p>${escapeHtml(item.a)}</p>
            </div>
          </details>`
        ).join('')}
      </div>
    </div>
  `;

  if (window.lucide) window.lucide.createIcons();
}

export function renderFeedbackPage(ctx) {
  const container = document.getElementById('page-feedback-content');
  if (!container) return;

  const isSignedIn = Boolean(ctx.state.user);

  if (!isSignedIn) {
    container.innerHTML = `
      <div class="content-page-shell">
        <div class="content-page-header">
          <p class="section-kicker">Support</p>
          <h1 class="page-title">Share Your Feedback</h1>
          <p class="page-lead">Report a bug, suggest an improvement, or tell us how TripMate can better serve your group trips.</p>
        </div>

        <div class="panel-card feedback-card">
          <div class="empty-state" style="border:none;padding:36px 20px;">
            <i data-lucide="message-square"></i>
            <h3>Sign in to submit feedback</h3>
            <p>Feedback is linked to your TripMate account so our team can review your submission accurately. No email input is required.</p>
            <button type="button" class="btn btn-primary" id="feedback-signin-btn">
              <span>Sign In to Continue</span>
              <i data-lucide="arrow-right"></i>
            </button>
          </div>
        </div>
      </div>
    `;
    document.getElementById('feedback-signin-btn')?.addEventListener('click', () => {
      ctx.state.pendingPostLoginAction = () => {
        ctx.navigateTo('/feedback');
      };
      ctx.state.authTab = 'login';
      ctx.navigateTo('/account');
    });
    if (window.lucide) window.lucide.createIcons();
    return;
  }

  container.innerHTML = `
    <div class="content-page-shell">
      <div class="content-page-header">
        <p class="section-kicker">Support</p>
        <h1 class="page-title">Share Your Feedback</h1>
        <p class="page-lead">Found an issue or have an idea for TripMate? Submit your feedback below and it will be reviewed by our team.</p>
      </div>

      <div class="panel-card feedback-card">
        <div id="feedback-success-banner" class="feedback-alert is-success hidden" role="status">
          <i data-lucide="check-circle-2"></i>
          <span id="feedback-success-text">Thank you for your feedback!</span>
        </div>

        <div id="feedback-error-banner" class="feedback-alert is-error hidden" role="alert"></div>

        <form id="feedback-form" class="auth-form" novalidate>
          <div class="form-field">
            <label class="form-label" for="feedback-category">Feedback Category</label>
            <select id="feedback-category" class="form-select" required>
              ${FEEDBACK_CATEGORIES.map(
                (cat) => `<option value="${escapeHtml(cat)}">${escapeHtml(cat)}</option>`
              ).join('')}
            </select>
          </div>

          <div class="form-field">
            <label class="form-label" for="feedback-subject">Subject</label>
            <input
              id="feedback-subject"
              class="form-input"
              type="text"
              required
              minlength="3"
              maxlength="140"
              placeholder="Brief summary of your feedback"
            />
          </div>

          <div class="form-field">
            <label class="form-label" for="feedback-description">Description</label>
            <textarea
              id="feedback-description"
              class="form-textarea"
              rows="6"
              required
              minlength="10"
              maxlength="2500"
              placeholder="Share the details, steps to reproduce a bug, or what you would like to see improved..."
            ></textarea>
            <span class="text-muted" style="font-size:12px;">
              Submitting as <strong>${escapeHtml(ctx.state.user.name)}</strong>${
                ctx.state.user.accountId
                  ? ` (<span class="mono-figure">${escapeHtml(ctx.state.user.accountId)}</span>)`
                  : ''
              }. No email address is required.
            </span>
          </div>

          <div style="display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap;">
            <a href="/" data-route="/" class="btn btn-outline">Back to Home</a>
            <button type="submit" id="feedback-submit-btn" class="btn btn-primary">
              <i data-lucide="send"></i>
              <span>Submit Feedback</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  `;

  document.getElementById('feedback-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const successBox = document.getElementById('feedback-success-banner');
    const successText = document.getElementById('feedback-success-text');
    const errorBox = document.getElementById('feedback-error-banner');
    const submitBtn = document.getElementById('feedback-submit-btn');

    successBox?.classList.add('hidden');
    errorBox?.classList.add('hidden');

    const category = document.getElementById('feedback-category')?.value || '';
    const subject = document.getElementById('feedback-subject')?.value.trim() || '';
    const description = document.getElementById('feedback-description')?.value.trim() || '';

    const showErr = (msg) => {
      if (errorBox) {
        errorBox.textContent = msg;
        errorBox.classList.remove('hidden');
      }
    };

    if (!FEEDBACK_CATEGORIES.includes(category)) {
      showErr('Please select a valid feedback category.');
      return;
    }
    if (!subject || subject.length < 3) {
      showErr('Please enter a subject of at least 3 characters.');
      return;
    }
    if (!description || description.length < 10) {
      showErr('Please provide at least 10 characters in your feedback description.');
      return;
    }

    if (submitBtn) submitBtn.disabled = true;
    try {
      const res = await api.submitFeedback({ category, subject, description });
      if (successText) {
        successText.textContent =
          res.message || 'Thank you! Your feedback has been submitted and saved for review.';
      }
      successBox?.classList.remove('hidden');
      document.getElementById('feedback-subject').value = '';
      document.getElementById('feedback-description').value = '';
      ctx.showToast('Feedback submitted successfully.', 'success');
    } catch (err) {
      showErr(err?.message || 'Unable to submit feedback right now. Please try again.');
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });

  if (window.lucide) window.lucide.createIcons();
}

export function renderPrivacyPage() {
  const container = document.getElementById('page-privacy-content');
  if (!container) return;

  container.innerHTML = `
    <div class="content-page-shell">
      <div class="content-page-header">
        <p class="section-kicker">Policy</p>
        <h1 class="page-title">Privacy Policy</h1>
        <p class="page-lead">How TripMate collects, stores, uses, and protects your trip and account information.</p>
      </div>

      <article class="panel-card legal-doc">
        <section class="legal-section">
          <h2>1. Information Collected During Registration</h2>
          <p>When you create a TripMate account, we collect your name, email address, and a securely hashed password. Each registered account is assigned a unique Account ID (for example, <code>USR-K8P492</code>) to support in-app trip invitations. We never store plain-text passwords.</p>
        </section>

        <section class="legal-section">
          <h2>2. Account and Participant Information</h2>
          <p>You may optionally add a UPI ID to your profile or to participants inside a trip to help friends record repayments. Trip creators can also add participants who do not have a TripMate account by entering a display name and an optional UPI ID.</p>
        </section>

        <section class="legal-section">
          <h2>3. Trip Details, Expenses, and Settlement Records</h2>
          <p>TripMate stores trip names, destinations, dates, currencies, Trip Codes, participant lists, expenses, itemized food bills with GST rates, activity logs, notifications, and recorded settlement payments so your group ledger remains synchronized and accessible across sessions.</p>
        </section>

        <section class="legal-section">
          <h2>4. Feedback Submissions</h2>
          <p>When you submit feedback through the Feedback page, we store the selected category, subject, description, submission timestamp, status, and your associated account name and Account ID so authorized administrators can review and resolve your submission. We do not ask you to provide an email address on the feedback form.</p>
        </section>

        <section class="legal-section">
          <h2>5. How Information Is Used</h2>
          <p>We use stored information solely to operate TripMate’s features: authenticating your session, calculating exact expense shares and settlements, sending in-app trip invitations and activity notifications, displaying your dashboards, and reviewing submitted feedback to improve the application.</p>
        </section>

        <section class="legal-section">
          <h2>6. Sharing With Authorized Trip Members</h2>
          <p>Trip data—including participants, expenses, itemized bills, balances, analytics, settlements, and trip activity—is shared only with the trip creator and users who have been authorized to access that trip (for example, after accepting a trip invitation). Account ID lookups return only a user’s display name and basic membership status, never emails, UPI IDs, or password data.</p>
        </section>

        <section class="legal-section">
          <h2>7. Data Protection and Retention</h2>
          <p>TripMate uses bcrypt password hashing, signed HTTP-only session cookies, server-side authorization checks, and database access controls to protect stored data. Trip records and feedback submissions are retained in the application database until deleted by an authorized user (such as deleting a trip) or removed through maintenance. No online system can guarantee absolute security, and users should use strong, unique passwords.</p>
        </section>

        <section class="legal-section">
          <h2>8. Account Deletion Requests</h2>
          <p>Trip owners can permanently delete trips they have created—along with all associated expenses, participants, activities, and settlement records—from the trip’s People &amp; Settings tab. If you need your account or stored feedback removed, you can submit a request through the <a href="/feedback" data-route="/feedback" class="inline-text-link">Feedback page</a> while signed in.</p>
        </section>

        <p class="legal-updated">Last updated: December 2026</p>
      </article>
    </div>
  `;
}

export function renderTermsPage() {
  const container = document.getElementById('page-terms-content');
  if (!container) return;

  container.innerHTML = `
    <div class="content-page-shell">
      <div class="content-page-header">
        <p class="section-kicker">Terms</p>
        <h1 class="page-title">Terms of Service</h1>
        <p class="page-lead">Guidelines and responsibilities for using TripMate to manage shared group travel expenses.</p>
      </div>

      <article class="panel-card legal-doc">
        <section class="legal-section">
          <h2>1. Acceptable Use of TripMate</h2>
          <p>TripMate is intended for tracking and splitting genuine group travel and shared expenses. You agree not to misuse the service, attempt unauthorized access to other users’ trips or administrative routes, abuse invitation or feedback features, or submit unlawful or harmful content.</p>
        </section>

        <section class="legal-section">
          <h2>2. User Account Responsibilities</h2>
          <p>You are responsible for maintaining the confidentiality of your login credentials and for activity performed under your account. Do not share your password with others, and sign out when using shared devices.</p>
        </section>

        <section class="legal-section">
          <h2>3. Accuracy of Expense Information</h2>
          <p>Calculations in TripMate depend on the amounts, GST rates, payers, and participant selections entered by trip members. Users are responsible for reviewing bills, itemized food entries, and split selections for accuracy before relying on calculated balances.</p>
        </section>

        <section class="legal-section">
          <h2>4. Responsibilities of Trip Creators and Participants</h2>
          <p>Trip creators and authorized members should share Trip Codes and send invitations only to intended travel companions. Participants should keep their own display names and optional UPI IDs accurate so group settlements remain clear.</p>
        </section>

        <section class="legal-section">
          <h2>5. Trip Invitations and Membership Acceptance</h2>
          <p>Sending a trip invitation does not automatically grant access to a trip. An invited user joins the shared trip and receives access to its ledger only after explicitly accepting the invitation. Declined or cancelled invitations do not grant access.</p>
        </section>

        <section class="legal-section">
          <h2>6. Expense Calculations and Settlement Tracking</h2>
          <p>TripMate performs integer-paisa calculations to divide equal splits, subset splits, and itemized GST bills and to propose minimum-transfer settlements. Recorded payments update balances inside the app based on user-entered confirmations.</p>
        </section>

        <section class="legal-section">
          <h2>7. UPI Links and Payment Handling</h2>
          <p><strong>Important:</strong> TripMate calculates and tracks shared expenses only. TripMate does not process, hold, transfer, verify, or guarantee any payments between users. UPI QR codes and payment links are provided strictly as convenience helpers that open your chosen external payment app; always verify the recipient’s name and UPI ID before completing any payment.</p>
        </section>

        <section class="legal-section">
          <h2>8. Limitations of Liability</h2>
          <p>TripMate is provided on an "as is" and "as available" basis without warranties of uninterrupted availability or absolute accuracy. To the extent permitted by applicable law, TripMate is not liable for financial disputes between group members, payment errors made in third-party apps, or data entered inaccurately by users.</p>
        </section>

        <section class="legal-section">
          <h2>9. Changes to the Service</h2>
          <p>Features, design elements, and these Terms may be updated from time to time as TripMate evolves. Continued use of TripMate after updates constitutes acceptance of the revised Terms.</p>
        </section>

        <p class="legal-updated">Last updated: December 2026</p>
      </article>
    </div>
  `;
}

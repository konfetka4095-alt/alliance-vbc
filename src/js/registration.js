const ALLIANCE_REGISTRATION_ENDPOINT =
  window.ALLIANCE_REGISTRATION_CONFIG && window.ALLIANCE_REGISTRATION_CONFIG.endpoint
    ? window.ALLIANCE_REGISTRATION_CONFIG.endpoint
    : "";


// Interactive Registration Wizard for Alliance Volleyball Club

const RegistrationModule = {
  initialized: false,
  currentStep: 1,
  skipProgramStep: false,
  selectedCategory: 'winter-house-st-gabriel-5-8',
  selectedSessionId: '',
  formData: {
    category: 'House League',
    division: 'House League — Grades 5–8',
    athleteName: '',
    athleteDob: '',
    athletePosition: 'Setter',
    schoolName: '',
    experienceYears: '2',
    parentName: '',
    parentEmail: '',
    parentPhone: '',
    howHeard: '',
    comments: ''
  },

  init() {
    if (this.initialized) return;
    this.initialized = true;
    this.bindEvents();
    this.openDirectRegistrationFromUrl();

    // Some in-app email browsers restore pages from cache instead of doing
    // a full reload. Re-check the URL when the page becomes visible again.
    window.addEventListener('pageshow', () => this.openDirectRegistrationFromUrl());
  },

  getDirectRegistrationFromUrl() {
    const params = new URLSearchParams(window.location.search);
    let program = (params.get('register') || '').trim();
    let session = (params.get('session') || '').trim();

    // Also support hash-based links as a fallback:
    // #register=clinic-8-11 or #register=12u&session=12u-2026-10-15
    if (!program && window.location.hash) {
      const hash = window.location.hash.replace(/^#/, '');
      const hashParams = new URLSearchParams(hash);
      program = (hashParams.get('register') || '').trim();
      session = (hashParams.get('session') || '').trim();
    }

    return { program, session };
  },

  openDirectRegistrationFromUrl() {
    const direct = this.getDirectRegistrationFromUrl();
    if (!direct.program) return;

    let attempts = 0;
    const tryOpen = () => {
      attempts += 1;

      const programsReady =
        window.ALLIANCE_PROGRAMS &&
        window.ALLIANCE_PROGRAMS[direct.program];

      const modalReady = document.getElementById('registrationModal');

      if (programsReady && modalReady) {
        this.openModal(direct.program, direct.session);
        return;
      }

      // Give programs.js + the modal DOM time to become available in slower
      // mobile/in-app browsers.
      if (attempts < 30) {
        window.setTimeout(tryOpen, 100);
      }
    };

    tryOpen();
  },

  bindEvents() {
    // Open Modal Triggers
    document.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-open-reg]');
      if (!btn) return;
      e.preventDefault();
      const preselected = btn.getAttribute('data-program-type') || 'programs';
      const preselectedSession = btn.getAttribute('data-session-id') || '';
      this.openModal(preselected, preselectedSession);
    });

    // Close Modal
    const modalBackdrop = document.getElementById('registrationModal');
    const closeBtn = document.getElementById('regModalClose');
    
    if (closeBtn) {
      closeBtn.addEventListener('click', () => this.closeModal());
    }

    if (modalBackdrop) {
      modalBackdrop.addEventListener('click', (e) => {
        if (e.target === modalBackdrop) this.closeModal();
      });
    }

    // Wizard Next & Prev Buttons
    const nextBtn = document.getElementById('regNextBtn');
    const prevBtn = document.getElementById('regPrevBtn');
    const submitBtn = document.getElementById('regSubmitBtn');

    if (nextBtn) nextBtn.addEventListener('click', () => this.nextStep());
    if (prevBtn) prevBtn.addEventListener('click', () => this.prevStep());
    if (submitBtn) submitBtn.addEventListener('click', (e) => this.submitRegistration(e));

    // Category Selector Cards
    document.querySelectorAll('.reg-cat-card').forEach(card => {
      card.addEventListener('click', () => {
        document.querySelectorAll('.reg-cat-card').forEach(c => c.classList.remove('selected'));
        card.classList.add('selected');
        this.selectedCategory = card.getAttribute('data-cat-value');
        this.selectedSessionId = '';
        this.formData.category = window.ALLIANCE_PROGRAMS[this.selectedCategory].category;
        this.requestId = null;
        document.querySelectorAll('.reg-cat-card').forEach(c => c.setAttribute('aria-pressed', String(c === card)));
        this.updateDivisions();
        this.configureAthleteFields();
        this.configureContactLabels();
      });
    });
  },

  openModal(categoryKey = 'programs', sessionId = '') {
    // Program-specific Register buttons already tell us what the parent chose,
    // so skip the redundant Program screen and start at Athlete Details.
    // Generic REGISTER buttons still keep the Program chooser because they do
    // not provide a specific program.
    this.skipProgramStep = categoryKey !== 'programs';
    this.currentStep = this.skipProgramStep ? 2 : 1;

    // The general Register buttons open the current Rep Tryout program chooser.
    if (categoryKey === 'programs') categoryKey = 'winter-house-st-gabriel-5-8';

    // Never silently fall back to 15U for an unknown clinic key.
    // A stale cached programs.js used to make newly added clinics open 15U.
    if (!window.ALLIANCE_PROGRAMS || !window.ALLIANCE_PROGRAMS[categoryKey]) {
      console.error('Unknown Alliance registration program:', categoryKey);
      alert('This program was just updated. Please refresh the page and try again.');
      return;
    }

    if ((window.ALLIANCE_ARCHIVED_PROGRAMS || []).includes(categoryKey) || window.ALLIANCE_PROGRAMS[categoryKey].registrationClosed) {
      alert('Registration for this past program is closed. Please choose a current winter program.');
      return;
    }
    this.selectedCategory = categoryKey;
    const program = window.ALLIANCE_PROGRAMS[categoryKey];
    const sessions = program.sessions || [];
    this.selectedSessionId = sessions.some(session => session.id === sessionId)
      ? sessionId
      : (sessions.length === 1 ? sessions[0].id : '');

    // Recurring clinics use a date instead of a fixed session ID.
    // Preselect the next valid clinic date so parents do not hit
    // "choose a valid upcoming date" before they can continue.
    if (program.recurringDay !== undefined && !this.selectedSessionId) {
      this.selectedSessionId = this.nextRecurringDate(program);
    }

    this.requestId = null;
    const photoConsent = document.getElementById('regPhotoVideoConsent');
    if (photoConsent) photoConsent.checked = false;
    const submit = document.getElementById('regSubmitBtn');
    submit.disabled = false; submit.textContent = 'Complete Registration ✓';
    
    // Select category card
    document.querySelectorAll('.reg-cat-card').forEach(c => {
      c.setAttribute('aria-pressed', String(c.getAttribute('data-cat-value') === categoryKey));
      if (c.getAttribute('data-cat-value') === categoryKey) {
        c.classList.add('selected');
        this.formData.category = window.ALLIANCE_PROGRAMS[categoryKey].category;
      } else {
        c.classList.remove('selected');
      }
    });

    this.updateDivisions();
    this.configureAthleteFields();
    this.configureContactLabels();
    this.configureStepIndicators();
    this.renderStep(this.currentStep);

    const modal = document.getElementById('registrationModal');
    if (modal) modal.classList.add('open');
    document.body.style.overflow = 'hidden';
  },

  isClinicOrLeague() {
    const program = window.ALLIANCE_PROGRAMS && window.ALLIANCE_PROGRAMS[this.selectedCategory];
    if (!program) return false;
    return ['Youth Volleyball Clinic','House League','Volleyball Camp'].includes(program.category);
  },

  addressOnlyLocation(value) {
    const text = String(value || '').trim();
    const parts = text.split(',').map(part => part.trim()).filter(Boolean);
    // Tryout locations are stored as "School Name, Street Address, City".
    // Registration screens intentionally show only "Street Address, City".
    return parts.length >= 3 ? parts.slice(1).join(', ') : text;
  },

  configureAthleteFields() {
    const schoolMode = this.isClinicOrLeague();
    const positionGroup = document.getElementById('regPositionGroup');
    const schoolGroup = document.getElementById('regSchoolGroup');
    const schoolInput = document.getElementById('regSchoolName');
    const reviewLabel = document.getElementById('revPositionLabel');

    if (positionGroup) positionGroup.hidden = schoolMode;
    if (schoolGroup) schoolGroup.hidden = !schoolMode;
    if (schoolInput) schoolInput.required = schoolMode;
    if (reviewLabel) reviewLabel.textContent = schoolMode ? 'School' : 'Position';
  },

  configureContactLabels() {
    const program = window.ALLIANCE_PROGRAMS && window.ALLIANCE_PROGRAMS[this.selectedCategory];
    const adultMode = program && program.category === 'Adult Volleyball Clinic';
    const stepTitle = document.getElementById('regContactStepTitle');
    const contactHeading = document.getElementById('regContactHeading');
    const contactNameLabel = document.getElementById('regContactNameLabel');
    const contactNameInput = document.getElementById('regParentName');
    const reviewLabel = document.getElementById('revParentContactLabel');

    if (stepTitle) stepTitle.textContent = adultMode ? 'Contact' : 'Parent';
    if (contactHeading) contactHeading.textContent = adultMode ? 'Participant / Contact Information' : 'Parent / Guardian Contact';
    if (contactNameLabel) contactNameLabel.textContent = adultMode ? 'Participant / Contact Full Name *' : 'Parent / Guardian Full Name *';
    if (contactNameInput) contactNameInput.placeholder = adultMode ? 'Full Name' : 'Parent First & Last Name';
    if (reviewLabel) reviewLabel.textContent = adultMode ? 'Participant / Contact' : 'Parent / Contact';
  },

  configureStepIndicators() {
    const programIndicator = document.getElementById('regInd1');
    const athleteIndicator = document.getElementById('regInd2');
    const parentIndicator = document.getElementById('regInd3');
    const reviewIndicator = document.getElementById('regInd4');

    if (programIndicator) {
      programIndicator.style.display = this.skipProgramStep ? 'none' : '';
    }

    const setBubble = (indicator, value) => {
      if (!indicator) return;
      const bubble = indicator.querySelector('.reg-step-bubble');
      if (bubble) bubble.textContent = value;
    };

    if (this.skipProgramStep) {
      setBubble(athleteIndicator, '1');
      setBubble(parentIndicator, '2');
      setBubble(reviewIndicator, '3');
    } else {
      setBubble(programIndicator, '1');
      setBubble(athleteIndicator, '2');
      setBubble(parentIndicator, '3');
      setBubble(reviewIndicator, '4');
    }
  },

  closeModal() {
    if (this.submitting) return;
    const modal = document.getElementById('registrationModal');
    if (modal) modal.classList.remove('open');
    document.body.style.overflow = '';
  },

  nextStep() {
    if (this.currentStep === 1) {
      // Move to Step 2
      this.currentStep = 2;
    } else if (this.currentStep === 2) {
      // Validate Step 2 inputs
      const athleteName = document.getElementById('regAthleteName').value.trim();
      const athleteDob = document.getElementById('regAthleteDob').value;
      const program = window.ALLIANCE_PROGRAMS[this.selectedCategory];
      if ((Array.isArray(program.campDays) || program.recurringDay !== undefined || (program.sessions && program.sessions.length)) && !this.getSelectedSession()) {
        alert('Please choose a valid upcoming date for the selected program.');
        return;
      }
      if (!athleteName || !athleteDob) {
        alert('Please provide the athlete\'s full name and date of birth.');
        return;
      }
      this.formData.athleteName = athleteName;
      this.formData.athleteDob = athleteDob;
      this.formData.division = document.getElementById('regDivisionSelect').value;

      if (this.isClinicOrLeague()) {
        const schoolName = document.getElementById('regSchoolName').value.trim();
        if (!schoolName) {
          alert('Please enter the athlete\'s current school.');
          return;
        }
        this.formData.schoolName = schoolName;
        this.formData.athletePosition = '';
      } else {
        this.formData.schoolName = '';
        this.formData.athletePosition = document.getElementById('regAthletePos').value;
      }
      this.formData.experienceYears = document.getElementById('regAthleteExp').value;
      this.currentStep = 3;
    } else if (this.currentStep === 3) {
      // Validate Step 3 inputs
      const parentName = document.getElementById('regParentName').value.trim();
      const parentEmail = document.getElementById('regParentEmail').value.trim();
      const parentPhone = document.getElementById('regParentPhone').value.trim();
      const howHeard = document.getElementById('regHowHeard').value;
      if (!parentName || !parentEmail || !parentPhone || !document.getElementById('regParentEmail').checkValidity()) {
        alert('Please fill in parent/guardian contact details.');
        return;
      }
      if (!howHeard) {
        alert('Please tell us how you heard about Alliance.');
        return;
      }
      this.formData.parentName = parentName;
      this.formData.parentEmail = parentEmail;
      this.formData.parentPhone = parentPhone;
      this.formData.howHeard = howHeard;
      this.formData.comments = document.getElementById('regComments').value.trim();
      
      this.populateReview();
      this.currentStep = 4;
    }

    this.renderStep(this.currentStep);
  },

  prevStep() {
    // When the program was already chosen from the website, Athlete Details is
    // the first visible step. Do not send the user back to the hidden selector.
    if (this.skipProgramStep && this.currentStep === 2) return;

    if (this.currentStep > 1) {
      this.currentStep--;
      this.renderStep(this.currentStep);
    }
  },

  renderStep(step) {
    const container = document.querySelector("#registrationModal .modal-container");
    if (container) container.scrollTop = 0;
    document.querySelectorAll('.reg-step-view').forEach(view => {
      view.style.display = 'none';
    });

    const currentView = document.getElementById(`regStepView${step}`);
    if (currentView) currentView.style.display = 'block';

    // Update Indicators
    for (let i = 1; i <= 4; i++) {
      const ind = document.getElementById(`regInd${i}`);
      if (!ind) continue;
      ind.classList.remove('active', 'completed');
      if (i === step) ind.classList.add('active');
      else if (i < step) ind.classList.add('completed');
    }

    // Buttons visibility
    const prevBtn = document.getElementById('regPrevBtn');
    const nextBtn = document.getElementById('regNextBtn');
    const submitBtn = document.getElementById('regSubmitBtn');

    if (prevBtn) {
      const firstVisibleStep = this.skipProgramStep ? 2 : 1;
      prevBtn.style.display = step === firstVisibleStep || step === 5 ? 'none' : 'inline-flex';
    }
    if (nextBtn) nextBtn.style.display = step >= 4 ? 'none' : 'inline-flex';
    if (submitBtn) submitBtn.style.display = step === 4 ? 'inline-flex' : 'none';
  },

  getSelectedSession() {
    const p = window.ALLIANCE_PROGRAMS[this.selectedCategory];
    if (p && Array.isArray(p.campDays)) {
      const dates = String(this.selectedSessionId || '').split(',').filter(Boolean);
      const ordered = [...new Set(dates)].sort();
      if (!ordered.length || ordered.length !== dates.length || ordered.some(d => !p.campDays.includes(d))) return null;
      const fee = ordered.length === p.campDays.length ? p.fullCampFee : ordered.length * p.fee;
      return { id: ordered.join(','), date: ordered.map(d => new Date(d+'T12:00:00Z').toLocaleDateString('en-CA',{timeZone:'UTC',month:'long',day:'numeric',year:'numeric'})).join(' · '), time:p.time, location:p.venue + ', ' + p.address, fee, count:ordered.length };
    }
    if (p && p.recurringDay !== undefined) {
      const date = this.selectedSessionId;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
      const parsed = new Date(date + 'T12:00:00Z');
      if (isNaN(parsed) || parsed.toISOString().slice(0,10) !== date || parsed.getUTCDay() !== p.recurringDay || date < this.clinicMinimumDate() || date > p.endDate) return null;
      return {id: date, date: parsed.toLocaleDateString('en-CA', {timeZone:'UTC', weekday:'long', year:'numeric', month:'long', day:'numeric'}), time:p.sessionTime, location:p.address};
    }
    if (!p || !p.sessions || !p.sessions.length) return null;
    return p.sessions.find(session => session.id === this.selectedSessionId) || null;
  },

  clinicMinimumDate() {
    const p = window.ALLIANCE_PROGRAMS[this.selectedCategory];
    const parts = new Intl.DateTimeFormat('en-CA', {timeZone:'America/Toronto', year:'numeric', month:'2-digit', day:'2-digit'}).formatToParts(new Date());
    const part = type => parts.find(p => p.type === type).value;
    return [part('year'),part('month'),part('day')].join('-') < p.startDate ? p.startDate : [part('year'),part('month'),part('day')].join('-');
  },

  nextRecurringDate(program) {
    if (!program || program.recurringDay === undefined) return '';

    const minDate = (() => {
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Toronto',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
      }).formatToParts(new Date());
      const part = type => parts.find(item => item.type === type).value;
      const today = [part('year'), part('month'), part('day')].join('-');
      return today < program.startDate ? program.startDate : today;
    })();

    let date = new Date(minDate + 'T12:00:00Z');
    for (let i = 0; i < 7; i++) {
      const iso = date.toISOString().slice(0, 10);
      if (date.getUTCDay() === program.recurringDay) {
        return iso <= program.endDate ? iso : '';
      }
      date.setUTCDate(date.getUTCDate() + 1);
    }

    return '';
  },

  sessionMarkup(reviewOnly = false) {
    const p = window.ALLIANCE_PROGRAMS[this.selectedCategory];
    const selected = this.getSelectedSession();
    if (Array.isArray(p.campDays)) {
      if (reviewOnly) return selected ? `<strong>${p.name}</strong><p><strong>Selected dates:</strong> ${selected.date}</p><p>${p.time}<br>${p.venue}<br>${p.address}</p><p><strong>Total: $${selected.fee} CAD</strong></p><p>Pay by e-transfer to Alliancevb.clinic@gmail.com. Your spot is not secured until payment has been completed.</p>` : '';
      const selectedDates=String(this.selectedSessionId||'').split(',');
      const days=p.campDays.map(iso=>{const d=new Date(iso+'T12:00:00Z');const label=d.toLocaleDateString('en-CA',{timeZone:'UTC',weekday:'short',month:'short',day:'numeric'});return `<label class="camp-date-choice"><input type="checkbox" name="campDay" value="${iso}" ${selectedDates.includes(iso)?'checked':''}><span>${label}</span></label>`;}).join('');
      return `<strong>${p.name}</strong><p>${p.time} · ${p.venue}<br>${p.address}</p><p class="session-choice-instruction">Choose any camp dates. $90 per day or $400 for all five days.</p><div class="camp-date-grid">${days}</div><div class="camp-price-summary"><span id="campSelectionCount">${selected?selected.count+' day(s) selected':'Select at least one date'}</span><strong id="campSelectionPrice">${selected?'$'+selected.fee+' CAD':'—'}</strong></div><button type="button" class="camp-select-all" id="campSelectAll">Select all 5 days — $400</button>`;
    }
    if (p.recurringDay !== undefined) {
      const fee = selected && selected.id <= p.freeThrough ? 0 : p.fee;
      const payment = fee === 0 ? 'No payment required for this practice.' : 'Please e-transfer $' + fee + ' to Alliancevb.clinic@gmail.com. Include the child’s name, grade group, practice date and parent phone number. Spot is not secured without payment.';
      if (reviewOnly && selected) return `<strong>${p.name}</strong><p>${selected.date}<br>${selected.time}<br>${this.addressOnlyLocation(selected.location)}</p><p>${p.eligibility || ''}</p><p><strong>$${fee} — one practice</strong></p><p>${payment}</p>`;
      return `<strong>${p.name}</strong><p>${p.address}<br>${p.time}</p><p>${p.payment}</p><label for="regClinicDate">Choose a ${p.dayName} practice date *</label><input class="form-control" type="date" id="regClinicDate" min="${this.clinicMinimumDate()}" max="${p.endDate}" value="${/^\d{4}-\d{2}-\d{2}$/.test(this.selectedSessionId) ? this.selectedSessionId : ''}" required><p class="session-choice-instruction">Book one date per registration; register again for additional dates.</p>`;
    }


    if (p.sessions && p.sessions.length) {
      if (reviewOnly && selected) {
        return `<strong>${p.name}</strong><p><strong>${selected.date}</strong><br>${selected.time}<br>${this.addressOnlyLocation(selected.location)}</p><p>${selected.fee === 0 ? 'No payment required.' : 'Winter season fee: $' + selected.fee + '. Please e-transfer to Alliancevb.clinic@gmail.com; your spot is not secured until payment is completed.'}</p>`;
      }

      const options = p.sessions.map(session => `
        <label class="tryout-session-choice${session.id === this.selectedSessionId ? ' selected' : ''}">
          <input type="radio" name="tryoutSession" value="${session.id}" ${session.id === this.selectedSessionId ? 'checked' : ''}>
          <span>
            <strong>${session.date}</strong>
            <small>${session.time} · ${session.fee === 0 ? 'FREE' : (session.fee !== undefined ? '$' + session.fee + ' total' : '')}</small>
            <small>${this.addressOnlyLocation(session.location)}</small>
          </span>
        </label>`).join('');

      return `<strong>${p.name}</strong><p class="session-choice-instruction">${'Choose a session *'}</p><div class="tryout-session-choices">${options}</div>`;
    }

    if (p.freeTrial) return `<strong>${p.name}</strong><p>${p.date}<br>${p.time}</p><p>${p.venue}<br>${p.address}</p><p>${p.payment}</p>`;
    return `<strong>${p.name}</strong><p>${p.date}<br>${p.time}</p><p>${p.address}</p>${p.entrance ? `<div class="entrance-note">${p.entrance}</div>` : ''}<p>${p.payment}</p>`;
  },

  updateDivisions() {
    const p = window.ALLIANCE_PROGRAMS[this.selectedCategory];
    const select = document.getElementById('regDivisionSelect');
    while (select.firstChild) select.removeChild(select.firstChild);
    select.appendChild(new Option(p.name, p.name));
    this.formData.division = p.name;
    document.getElementById('regSessionSummary').innerHTML = this.sessionMarkup();
    if (Array.isArray(p.campDays)) {
      const inputs=[...document.querySelectorAll('input[name="campDay"]')];
      const syncCamp=()=>{
        this.selectedSessionId=inputs.filter(x=>x.checked).map(x=>x.value).sort().join(',');
        this.requestId=null;
        const selection=this.getSelectedSession();
        document.getElementById('campSelectionCount').textContent=selection?selection.count+' day(s) selected':'Select at least one date';
        document.getElementById('campSelectionPrice').textContent=selection?'$'+selection.fee+' CAD':'—';
        inputs.forEach(x=>x.closest('.camp-date-choice')?.classList.toggle('selected',x.checked));
      };
      inputs.forEach(input=>input.addEventListener('change',syncCamp));
      document.getElementById('campSelectAll')?.addEventListener('click',()=>{inputs.forEach(input=>input.checked=true);syncCamp();});
      syncCamp();
    }
    const clinicDate = document.getElementById('regClinicDate');
    if (clinicDate) clinicDate.addEventListener('change', () => {
      this.selectedSessionId = clinicDate.value;
      this.requestId = null;
      clinicDate.setCustomValidity(this.getSelectedSession() ? '' : 'Choose an upcoming ' + p.dayName + ' between ' + p.startDate + ' and ' + p.endDate + '.');
      clinicDate.reportValidity();
    });

    document.querySelectorAll('input[name="tryoutSession"]').forEach(input => {
      input.addEventListener('change', () => {
        this.selectedSessionId = input.value;
        this.requestId = null;
        document.querySelectorAll('.tryout-session-choice').forEach(choice => {
          choice.classList.toggle('selected', choice.contains(input) && input.checked);
        });
      });
    });
  },

  populateReview() {
    document.getElementById('revSessionSummary').innerHTML = this.sessionMarkup(true);
    document.getElementById('revCategory').textContent = this.formData.category;
    document.getElementById('revDivision').textContent = this.formData.division;
    document.getElementById('revAthleteName').textContent = this.formData.athleteName;
    document.getElementById('revAthleteDob').textContent = this.formData.athleteDob;
    document.getElementById('revPosition').textContent = this.isClinicOrLeague() ? (this.formData.schoolName || '-') : (this.formData.athletePosition || '-');
    document.getElementById('revPositionLabel').textContent = this.isClinicOrLeague() ? 'School' : 'Position';
    document.getElementById('revHowHeard').textContent = this.formData.howHeard || '-';
    document.getElementById('revParentName').textContent = this.formData.parentName;
    document.getElementById('revParentEmail').textContent = this.formData.parentEmail;
    document.getElementById('revParentPhone').textContent = this.formData.parentPhone;
  },

 async submitRegistration(e) {
  e.preventDefault();
  if (this.submitting) return;
  if (!ALLIANCE_REGISTRATION_ENDPOINT) {
    alert('Online registration is being updated. Please contact info@alliancevbc.ca to register.');
    return;
  }
  const consentBox = document.getElementById('regPhotoVideoConsent');
  if (!consentBox || !consentBox.checked) {
    alert('Please review and acknowledge the Photo & Video Policy before registering.');
    if (consentBox) consentBox.focus();
    return;
  }
  this.submitting = true;
  this.requestId = this.requestId || this.createRequestId();

  const submitBtn =
    document.getElementById("regSubmitBtn");

  const originalText = submitBtn.innerHTML;

  submitBtn.innerHTML = "Submitting...";
  submitBtn.disabled = true;

  const payload = new URLSearchParams({
    formType: "registration",
    programId: this.selectedCategory,
    sessionId: this.selectedSessionId || '',
    requestId: this.requestId,

    category:
      this.formData.category || "",

    division:
      this.formData.division || "",

    athleteName:
      this.formData.athleteName || "",

    athleteDob:
      this.formData.athleteDob || "",

    athletePosition:
      this.formData.athletePosition || "",

    schoolName:
      this.formData.schoolName || "",

    experienceYears:
      this.formData.experienceYears || "",

    parentName:
      this.formData.parentName || "",

    parentEmail:
      this.formData.parentEmail || "",

    parentPhone:
      this.formData.parentPhone || "",

    howHeard:
      this.formData.howHeard || "",

    comments:
      this.formData.comments || "",

    photoVideoConsent: "Yes",
    photoVideoPolicyVersion: "2026-10-17",
    website: "",
    sourceUrl: window.location.href
  });

  const controller = new AbortController();
  const requestTimeout = window.setTimeout(() => controller.abort(), 25000);

  try {
    const response = await fetch(
      ALLIANCE_REGISTRATION_ENDPOINT,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8"
        },
        body: payload.toString(),
        signal: controller.signal,
        cache: "no-store"
      }
    );

    const responseText = await response.text();
    let result = null;

    try {
      result = responseText ? JSON.parse(responseText) : null;
    } catch (parseError) {
      throw new Error('Registration service returned an unreadable response. Please try again.');
    }

    if (!response.ok || !result || !result.ok) {
      throw new Error((result && result.error) || 'Registration was not saved.');
    }
    document.getElementById('confirmationEmailStatus').textContent = result.emailStatus === 'sent'
      ? 'Your confirmation email has been sent. Please check your inbox and spam folder.'
      : 'Your confirmation email is pending. Please contact info@alliancevbc.ca if it does not arrive.';
    this.currentStep = 5;
    this.renderStep(5);

    const confirmName =
      document.getElementById(
        "confirmAthleteName"
      );

    if (confirmName) {
      confirmName.textContent =
        this.formData.athleteName;
    }

  } catch (error) {
    console.error(
      "Registration submission failed:",
      error
    );

    const message = error && error.name === 'AbortError'
      ? 'The registration service took too long to respond. Your request may still have reached Alliance. Please wait a moment and press Complete Registration again; the same registration ID will be reused so it will not create a duplicate.'
      : (error && error.message
          ? error.message
          : 'Registration could not be submitted. Please try again or contact Alliance directly.');

    alert('Registration could not be submitted: ' + message);

    submitBtn.innerHTML = originalText;
    submitBtn.disabled = false;
  } finally {
    window.clearTimeout(requestTimeout);
    this.submitting = false;
  }
},

createRequestId() {
  if (window.crypto && typeof window.crypto.randomUUID === 'function') {
    return window.crypto.randomUUID();
  }

  const randomPart = Math.random().toString(36).slice(2);
  return 'reg-' + Date.now().toString(36) + '-' + randomPart + '-' + Math.random().toString(36).slice(2);
}
};

window.RegistrationModule = RegistrationModule;

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => RegistrationModule.init(), { once: true });
} else {
  RegistrationModule.init();
}

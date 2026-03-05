(() => {

  /* ════════════════════════════════════════
     HAMBURGER / MOBILE NAV
  ════════════════════════════════════════ */
  const hamburger = document.getElementById('hamburger');
  const mobileNav = document.getElementById('mobileNav');

  if (hamburger && mobileNav) {
    hamburger.addEventListener('click', () => {
      hamburger.classList.toggle('open');
      mobileNav.classList.toggle('open');
    });
    mobileNav.querySelectorAll('a').forEach(link => {
      link.addEventListener('click', () => {
        hamburger.classList.remove('open');
        mobileNav.classList.remove('open');
      });
    });
    mobileNav.querySelectorAll('.mobile-toggle-btn').forEach(btn => {
      btn.addEventListener('click', e => {
        e.preventDefault();
        const targetMenu = document.getElementById(btn.getAttribute('data-target'));
        if (targetMenu) {
          targetMenu.classList.toggle('open');
          const icon = btn.querySelector('i');
          if (icon) icon.style.transform = targetMenu.classList.contains('open') ? 'rotate(180deg)' : '';
        }
      });
    });
  }

  /* ════════════════════════════════════════
     STICKY HEADER
  ════════════════════════════════════════ */
  const siteHeader = document.getElementById('siteHeader');
  if (siteHeader) {
    window.addEventListener('scroll', () => {
      siteHeader.classList.toggle('scrolled', window.scrollY > 10);
    }, { passive: true });
  }

  /* ════════════════════════════════════════
     HERO SLIDER
  ════════════════════════════════════════ */
  const slides = Array.from(document.querySelectorAll('.slide'));
  const dotsContainer = document.getElementById('sliderDots');
  let curSlide = 0, sliderTimer;

  if (slides.length > 0) {
    if (dotsContainer) {
      slides.forEach((_, i) => {
        const dot = document.createElement('div');
        dot.className = 'dot' + (i === 0 ? ' active' : '');
        dot.addEventListener('click', () => { goToSlide(i); resetTimer(); });
        dotsContainer.appendChild(dot);
      });
    }
    function goToSlide(n) {
      const dots = dotsContainer ? dotsContainer.querySelectorAll('.dot') : [];
      slides[curSlide].classList.remove('active');
      if (dots.length) dots[curSlide].classList.remove('active');
      curSlide = (n + slides.length) % slides.length;
      slides[curSlide].classList.add('active');
      if (dots.length) dots[curSlide].classList.add('active');
    }
    function resetTimer() {
      clearInterval(sliderTimer);
      sliderTimer = setInterval(() => goToSlide(curSlide + 1), 6000);
    }
    resetTimer();
  }

  /* ════════════════════════════════════════
     APPLY MODAL
  ════════════════════════════════════════ */
  const applyModal = document.getElementById('applyModal');

  function openModal() {
    if (applyModal) { applyModal.classList.add('open'); document.body.style.overflow = 'hidden'; }
  }
  function closeModal() {
    if (applyModal) { applyModal.classList.remove('open'); document.body.style.overflow = ''; }
  }

  ['applyBtn','applyBtnMobile','applyHero','applyHero2','applyStrip','applyBtn2'].forEach(id => {
    const btn = document.getElementById(id);
    if (btn) btn.addEventListener('click', openModal);
  });
  document.querySelectorAll('.btn-apply').forEach(btn => btn.addEventListener('click', openModal));

  const modalCloseBtn = document.getElementById('modalClose');
  if (modalCloseBtn) modalCloseBtn.addEventListener('click', closeModal);
  if (applyModal) {
    applyModal.addEventListener('click', e => { if (e.target === applyModal) closeModal(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && applyModal.classList.contains('open')) closeModal(); });
  }

  /* ════════════════════════════════════════
     MULTI-STEP FORM
  ════════════════════════════════════════ */
  const stepPanels = Array.from(document.querySelectorAll('.step-panel'));
  let currentStep = 0;

  function goToStep(n) {
    stepPanels.forEach((p, i) => p.classList.toggle('active', i === n));
    ['sd1','sd2','sd3'].forEach((id, i) => {
      const d = document.getElementById(id);
      if (!d) return;
      d.classList.remove('active','done');
      if (i < n) d.classList.add('done');
      else if (i === n) d.classList.add('active');
    });
    ['sl1','sl2'].forEach((id, i) => {
      const l = document.getElementById(id);
      if (l) l.classList.toggle('done', i < n);
    });
    currentStep = n;
  }

  const next1 = document.getElementById('next1');
  const next2 = document.getElementById('next2');
  const prev2 = document.getElementById('prev2');
  const prev3 = document.getElementById('prev3');
  if (next1) next1.addEventListener('click', () => goToStep(1));
  if (next2) next2.addEventListener('click', () => goToStep(2));
  if (prev2) prev2.addEventListener('click', () => goToStep(0));
  if (prev3) prev3.addEventListener('click', () => goToStep(1));

  const applyForm = document.getElementById('applyForm');
  if (applyForm) {
    applyForm.addEventListener('submit', async e => {
      e.preventDefault();
      const fd = new FormData(applyForm);
      applyForm.querySelectorAll('input[type=file]').forEach(input => {
        Array.from(input.files).forEach(f => fd.append(input.name, f));
      });
      try {
        const resp = await fetch('/api/apply', { method: 'POST', body: fd });
        const data = await resp.json();
        if (data && data.ok) {
          applyForm.reset(); goToStep(0); closeModal();
          alert('Application submitted! We will contact you via email.');
        } else { alert('Submission failed — please try again.'); }
      } catch { alert('Network error — please check your connection.'); }
    });
  }

  /* ════════════════════════════════════════
     ACCORDION
  ════════════════════════════════════════ */
  document.querySelectorAll('.accordion-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const item = btn.closest('.accordion-item');
      const isOpen = item.classList.contains('open');
      const accordion = item.closest('.accordion');
      if (accordion) accordion.querySelectorAll('.accordion-item.open').forEach(i => i.classList.remove('open'));
      if (!isOpen) item.classList.add('open');
    });
  });

  /* ════════════════════════════════════════
     ACTIVE NAV
  ════════════════════════════════════════ */
  const path = window.location.pathname;
  document.querySelectorAll('.main-nav > li > a').forEach(a => {
    if (a.getAttribute('href') === path) a.closest('li').classList.add('active');
  });

  /* ════════════════════════════════════════
     GALLERY LIGHTBOX
  ════════════════════════════════════════ */
  const galleryGrid = document.getElementById('galleryGrid');
  const lightbox = document.getElementById('lightbox');
  if (galleryGrid && lightbox) {
    const lbImg = document.getElementById('lbImg');
    const imgs = Array.from(galleryGrid.querySelectorAll('.gallery-item img'));
    let cur = 0;
    function openLb(i) { cur=i; lbImg.src=imgs[i].src; lbImg.alt=imgs[i].alt; lightbox.classList.add('open'); document.body.style.overflow='hidden'; }
    function closeLb() { lightbox.classList.remove('open'); document.body.style.overflow=''; }
    imgs.forEach((img, i) => img.closest('.gallery-item').addEventListener('click', () => openLb(i)));
    document.getElementById('lbClose').addEventListener('click', closeLb);
    document.getElementById('lbPrev').addEventListener('click', () => openLb((cur-1+imgs.length)%imgs.length));
    document.getElementById('lbNext').addEventListener('click', () => openLb((cur+1)%imgs.length));
    lightbox.addEventListener('click', e => { if(e.target===lightbox) closeLb(); });
    document.addEventListener('keydown', e => {
      if (!lightbox.classList.contains('open')) return;
      if (e.key==='Escape') closeLb();
      if (e.key==='ArrowLeft') openLb((cur-1+imgs.length)%imgs.length);
      if (e.key==='ArrowRight') openLb((cur+1)%imgs.length);
    });
  }

})();

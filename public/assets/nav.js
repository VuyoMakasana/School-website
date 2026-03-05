// Shared nav injection for all pages
// Injects header, mobile nav, footer, and apply modal into every page
(function(){
  var NAV_HTML = `
<header class="site-header" id="siteHeader">
  <div class="container header-inner">
    <a href="/" class="brand">
      <img src="/images/school logo.png" alt="Prestige High School" class="logo">
      <div class="school-name">
        <div class="name">Prestige High School</div>
        <div class="tagline">Excellence · Character · Leadership</div>
      </div>
    </a>
    <nav aria-label="Main Navigation">
      <ul class="main-nav" id="mainNav">
        <li><a href="/">Home</a></li>
        <li>
          <span>General <i class="fas fa-chevron-down"></i></span>
          <ul class="dropdown">
            <li><a href="/pages/history.html"><span class="menu-icon">📜</span> Our History</a></li>
            <li><a href="/pages/conduct.html"><span class="menu-icon">📋</span> Code of Conduct</a></li>
            <li><a href="/pages/management.html"><span class="menu-icon">👥</span> Senior Management</a></li>
            <li><a href="/pages/pillars.html"><span class="menu-icon">🏛️</span> Four Pillars</a></li>
            <li><a href="/pages/grade-heads.html"><span class="menu-icon">🎓</span> Grade Heads</a></li>
            <li><a href="/pages/prospectus.html"><span class="menu-icon">📖</span> Prospectus</a></li>
          </ul>
        </li>
        <li>
          <span>Academics <i class="fas fa-chevron-down"></i></span>
          <ul class="dropdown">
            <li><a href="/pages/subjects.html"><span class="menu-icon">📚</span> Subject Heads</a></li>
            <li><a href="/pages/academics.html"><span class="menu-icon">🏆</span> Academic Excellence</a></li>
          </ul>
        </li>
        <li>
          <span>Clubs &amp; Sports <i class="fas fa-chevron-down"></i></span>
          <ul class="dropdown">
            <li><a href="/pages/sports.html"><span class="menu-icon">⚽</span> Sports</a></li>
            <li><a href="/pages/clubs.html"><span class="menu-icon">🎭</span> Clubs &amp; Societies</a></li>
            <li><a href="/pages/gallery.html"><span class="menu-icon">🖼️</span> Gallery</a></li>
          </ul>
        </li>
        <li>
          <span>Admissions <i class="fas fa-chevron-down"></i></span>
          <ul class="dropdown">
            <li><a href="/pages/admissions.html"><span class="menu-icon">✍️</span> How to Apply</a></li>
            <li><a href="/pages/fees.html"><span class="menu-icon">💰</span> Fees &amp; Funding</a></li>
            <li><a href="/pages/policies.html"><span class="menu-icon">📄</span> Policies</a></li>
          </ul>
        </li>
        <li><a href="/pages/contact.html">Contact Us</a></li>
      </ul>
    </nav>
    <div class="header-cta">
      <button class="btn btn-primary btn-apply" id="applyBtn">Apply Now</button>
      <button class="hamburger" id="hamburger" aria-label="Open menu">
        <span></span><span></span><span></span>
      </button>
    </div>
  </div>
</header>
<nav class="mobile-nav" id="mobileNav">
  <ul>
    <li><a href="/">Home</a></li>
    <li>
      <button class="mobile-toggle-btn" data-target="mob-general">General <i class="fas fa-chevron-down"></i></button>
      <ul class="mobile-sub" id="mob-general">
        <li><a href="/pages/history.html">Our History</a></li>
        <li><a href="/pages/conduct.html">Code of Conduct</a></li>
        <li><a href="/pages/management.html">Senior Management</a></li>
        <li><a href="/pages/pillars.html">Four Pillars</a></li>
        <li><a href="/pages/grade-heads.html">Grade Heads</a></li>
        <li><a href="/pages/prospectus.html">Prospectus</a></li>
      </ul>
    </li>
    <li>
      <button class="mobile-toggle-btn" data-target="mob-academics">Academics <i class="fas fa-chevron-down"></i></button>
      <ul class="mobile-sub" id="mob-academics">
        <li><a href="/pages/subjects.html">Subject Heads</a></li>
        <li><a href="/pages/academics.html">Academic Excellence</a></li>
      </ul>
    </li>
    <li>
      <button class="mobile-toggle-btn" data-target="mob-clubs">Clubs &amp; Sports <i class="fas fa-chevron-down"></i></button>
      <ul class="mobile-sub" id="mob-clubs">
        <li><a href="/pages/sports.html">Sports</a></li>
        <li><a href="/pages/clubs.html">Clubs &amp; Societies</a></li>
        <li><a href="/pages/gallery.html">Gallery</a></li>
      </ul>
    </li>
    <li>
      <button class="mobile-toggle-btn" data-target="mob-admissions">Admissions <i class="fas fa-chevron-down"></i></button>
      <ul class="mobile-sub" id="mob-admissions">
        <li><a href="/pages/admissions.html">How to Apply</a></li>
        <li><a href="/pages/fees.html">Fees &amp; Funding</a></li>
        <li><a href="/pages/policies.html">Policies</a></li>
      </ul>
    </li>
    <li><a href="/pages/contact.html">Contact Us</a></li>
    <li><button class="btn btn-primary" style="margin-top:16px;width:100%;justify-content:center" id="applyBtnMobile">Apply Now</button></li>
  </ul>
</nav>`;

  var FOOTER_HTML = `
<footer class="site-footer">
  <div class="container">
    <div class="footer-grid">
      <div class="footer-brand">
        <img src="/images/school logo.png" alt="Logo" class="footer-logo">
        <div class="footer-name">Prestige High School</div>
        <p>Empowering learners since 1984. We cultivate excellence, character, and leadership in every student.</p>
        <div class="socials" style="margin-top:20px">
          <a href="#" class="social-btn" aria-label="Facebook"><i class="fab fa-facebook-f"></i></a>
          <a href="#" class="social-btn" aria-label="Instagram"><i class="fab fa-instagram"></i></a>
          <a href="#" class="social-btn" aria-label="TikTok"><i class="fab fa-tiktok"></i></a>
          <a href="#" class="social-btn" aria-label="WhatsApp"><i class="fab fa-whatsapp"></i></a>
          <a href="#" class="social-btn" aria-label="YouTube"><i class="fab fa-youtube"></i></a>
        </div>
      </div>
      <div class="footer-col">
        <h4>General</h4>
        <ul>
          <li><a href="/pages/history.html">Our History</a></li>
          <li><a href="/pages/conduct.html">Code of Conduct</a></li>
          <li><a href="/pages/management.html">Senior Management</a></li>
          <li><a href="/pages/pillars.html">Four Pillars</a></li>
          <li><a href="/pages/grade-heads.html">Grade Heads</a></li>
          <li><a href="/pages/prospectus.html">Prospectus</a></li>
        </ul>
      </div>
      <div class="footer-col">
        <h4>Academics &amp; Life</h4>
        <ul>
          <li><a href="/pages/subjects.html">Subject Heads</a></li>
          <li><a href="/pages/academics.html">Academic Excellence</a></li>
          <li><a href="/pages/sports.html">Sports</a></li>
          <li><a href="/pages/clubs.html">Clubs &amp; Societies</a></li>
          <li><a href="/pages/gallery.html">Gallery</a></li>
        </ul>
      </div>
      <div class="footer-col">
        <h4>Admissions</h4>
        <ul>
          <li><a href="/pages/admissions.html">How to Apply</a></li>
          <li><a href="/pages/fees.html">Fees &amp; Funding</a></li>
          <li><a href="/pages/policies.html">Policies</a></li>
          <li><a href="/pages/contact.html">Contact Us</a></li>
        </ul>
      </div>
    </div>
    <div class="footer-bottom">
      <div>© 2025 Prestige High School. All rights reserved.</div>
      <div>123 Prestige Avenue, City, Province · +27 11 123 4567</div>
    </div>
  </div>
</footer>`;

  var MODAL_HTML = `
<div class="modal-overlay" id="applyModal">
  <div class="modal-dialog">
    <div class="modal-header">
      <h2>Apply to Prestige High School</h2>
      <p>Complete all three steps to submit your application</p>
      <button class="modal-close-btn" id="modalClose" aria-label="Close">✕</button>
    </div>
    <div class="modal-body">
      <div class="step-indicators">
        <div class="step-dot active" id="sd1">1</div>
        <div class="step-line" id="sl1"></div>
        <div class="step-dot" id="sd2">2</div>
        <div class="step-line" id="sl2"></div>
        <div class="step-dot" id="sd3">3</div>
      </div>
      <form id="applyForm" novalidate>
        <div class="step-panel active" id="step1">
          <h3>👤 Student Information</h3>
          <div class="form-row">
            <div class="form-group"><label for="studentFullName">Full Name *</label><input id="studentFullName" name="studentFullName" aria-label="Student full name" required placeholder="e.g. Thabo Mokoena"></div>
            <div class="form-group"><label for="dob">Date of Birth *</label><input id="dob" name="dob" aria-label="Date of birth" placeholder="YYYY-MM-DD" type="date" required></div>
          </div>
          <div class="form-row">
            <div class="form-group"><label for="grade">Grade Applying For *</label>
              <select id="grade" name="grade" aria-label="Grade applying for" required>
                <option value="">Select Grade</option>
                <option>Grade 8</option><option>Grade 9</option><option>Grade 10</option><option>Grade 11</option><option>Grade 12</option>
              </select>
            </div>
            <div class="form-group"><label for="idNumber">ID / Passport Number *</label><input id="idNumber" name="idNumber" aria-label="ID or passport number" placeholder="ID / Passport" required></div>
          </div>
          <div class="form-row">
            <div class="form-group"><label for="studentIdFile">Certified ID *</label><input id="studentIdFile" name="studentIdFile" aria-label="Certified ID document" type="file" accept="image/*,.pdf" required></div>
            <div class="form-group"><label for="previousSchool">Previous School</label><input id="previousSchool" name="previousSchool" aria-label="Previous school" placeholder="Previous school (optional)"></div>
          </div>
          <div class="form-group"><label for="reportFile">Latest School Report</label><input id="reportFile" name="reportFile" aria-label="Latest school report" type="file" accept=".pdf,image/*"></div>
          <div class="multi-step-controls"><button type="button" class="btn btn-primary" id="next1">Next Step →</button></div>
        </div>
        <div class="step-panel" id="step2">
          <h3>📍 Contact &amp; Address</h3>
          <div class="form-row">
            <div class="form-group"><label for="phone">Phone *</label><input id="phone" name="phone" aria-label="Phone number" type="tel" placeholder="e.g. +27 82 123 4567" required></div>
            <div class="form-group"><label for="email">Email *</label><input id="email" name="email" aria-label="Email address" type="email" placeholder="name@example.com" required></div>
          </div>
          <div class="form-row">
            <div class="form-group"><label for="province">Province *</label><input id="province" name="province" aria-label="Province" placeholder="Province" required></div>
            <div class="form-group"><label for="city">City *</label><input id="city" name="city" aria-label="City" placeholder="City / Town" required></div>
          </div>
          <div class="form-row">
            <div class="form-group"><label for="suburb">Suburb</label><input id="suburb" name="suburb" aria-label="Suburb" placeholder="Suburb (optional)"></div>
            <div class="form-group"><label for="postalCode">Postal Code</label><input id="postalCode" name="postalCode" aria-label="Postal code" placeholder="Postal code"></div>
          </div>
          <div class="multi-step-controls">
            <button type="button" class="btn btn-outline-navy" id="prev2">← Back</button>
            <button type="button" class="btn btn-primary" id="next2">Next Step →</button>
          </div>
        </div>
        <div class="step-panel" id="step3">
          <h3>👨‍👩‍👧 Parent / Guardian</h3>
          <div class="form-row">
            <div class="form-group"><label for="guardianFullName">Full Name *</label><input id="guardianFullName" name="guardianFullName" aria-label="Guardian full name" placeholder="e.g. Nomvula Mokoena" required></div>
            <div class="form-group"><label for="relationship">Relationship *</label>
              <select id="relationship" name="relationship" aria-label="Relationship to student" required>
                <option value="">Select</option>
                <option>Father</option><option>Mother</option><option>Guardian</option><option>Other</option>
              </select>
            </div>
          </div>
          <div class="form-row">
            <div class="form-group"><label for="guardianPhone">Guardian Phone *</label><input id="guardianPhone" name="guardianPhone" aria-label="Guardian phone" type="tel" placeholder="e.g. +27 82 123 4567" required></div>
            <div class="form-group"><label for="guardianEmail">Guardian Email *</label><input id="guardianEmail" name="guardianEmail" aria-label="Guardian email" type="email" placeholder="guardian@example.com" required></div>
          </div>
          <div class="form-row">
            <div class="form-group"><label for="guardianIdFile">Certified Guardian ID *</label><input id="guardianIdFile" name="guardianIdFile" aria-label="Certified guardian ID" type="file" accept="image/*,.pdf" required></div>
            <div class="form-group"><label for="employmentStatus">Employment Status</label>
              <select id="employmentStatus" name="employmentStatus" aria-label="Employment status">
                <option>Employed</option><option>Self-Employed</option><option>Unemployed</option><option>Retired</option>
              </select>
            </div>
          </div>
          <div class="form-group"><label for="notes">Additional Notes</label><textarea id="notes" name="notes" aria-label="Additional notes" rows="3" placeholder="Any additional information"></textarea></div>
          <div class="multi-step-controls">
            <button type="button" class="btn btn-outline-navy" id="prev3">← Back</button>
            <button type="submit" class="btn btn-gold">Submit Application ✓</button>
          </div>
        </div>
      </form>
    </div>
  </div>
</div>`;

  // Inject into page
  document.body.insertAdjacentHTML('afterbegin', NAV_HTML);
  document.body.insertAdjacentHTML('beforeend', FOOTER_HTML);
  document.body.insertAdjacentHTML('beforeend', MODAL_HTML);

  // Mark active nav link
  var path = window.location.pathname;
  document.querySelectorAll('.main-nav a').forEach(function(a){
    if(a.getAttribute('href') === path) {
      a.closest('li.main-nav > li') && a.closest('li').classList.add('active');
    }
  });
})();

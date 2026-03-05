// Simple fade-in animation

document.addEventListener("DOMContentLoaded", function() {
  const section = document.querySelector(".history-section");
  section.style.opacity = 0;
  section.style.transform = "translateY(20px)";
  section.style.transition = "all 0.6s ease";

  setTimeout(() => {
    section.style.opacity = 1;
    section.style.transform = "translateY(0)";
  }, 200);
});
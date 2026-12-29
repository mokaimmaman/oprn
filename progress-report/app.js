/*
 * JS delivery for the Progress Report replica.
 *
 * Everything that HTML can draw (text, tables, borders) lives in index.html.
 * The parts HTML cannot draw are delivered from here as cropped images:
 * student photo, madrasa logo, both signatures, the handwritten
 * attendance numbers (77 / 33 / 44) and the blue floral cloth.
 */
(function () {
  "use strict";

  var ASSETS = {
    studentPhoto:   "assets/student-photo.jpg",
    logo:           "assets/logo.png",
    signTeacher:    "assets/signature-class-teacher.png",
    signPrincipal:  "assets/signature-principal.png",
    hand77:         "assets/hand-77.png",
    hand33:         "assets/hand-33.png",
    hand44:         "assets/hand-44.png",
    cloth:          "assets/cloth.jpg"
  };

  // 1) Deliver every cropped image into its placeholder <img data-asset="…">.
  document.querySelectorAll("[data-asset]").forEach(function (img) {
    var key = img.getAttribute("data-asset");
    if (ASSETS[key]) img.src = ASSETS[key];
  });

  // 2) Blue floral cloth behind the paper.
  var stage = document.getElementById("stage");
  if (stage && ASSETS.cloth) {
    stage.style.backgroundImage =
      "linear-gradient(rgba(16,38,82,.28), rgba(16,38,82,.28)), url(" + ASSETS.cloth + ")";
  }

  // 3) Fit the fixed 1600×900 stage (16:9, same ratio as the source photo)
  //    into any viewport without distorting size, ratio or style.
  var DESIGN_W = 1600, DESIGN_H = 900;
  var wrap = document.getElementById("stageWrap");

  function fit() {
    if (!wrap) return;
    var scale = Math.min(window.innerWidth / DESIGN_W, window.innerHeight / DESIGN_H);
    wrap.style.transform = "translate(-50%, -50%) scale(" + scale + ")";
  }
  window.addEventListener("resize", fit);
  fit();
})();

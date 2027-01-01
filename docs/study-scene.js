/* SVG cùng trang để dừng từng lớp được cả khi mở bản ngoại tuyến bằng file://. */
'use strict';
function studyScene() {
  return `<div class="scene-window" aria-hidden="true">
<svg class="scene-art" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 880 960" fill="none">
  <!-- Góc học bên cửa sổ lúc hoàng hôn -->
  <defs>
    <linearGradient id="dusk-sky" x2="0" y2="1">
      <stop stop-color="#081531"/><stop offset=".28" stop-color="#163362"/><stop offset=".46" stop-color="#395489"/><stop offset=".61" stop-color="#9976a0"/><stop offset=".74" stop-color="#ffab7e"/><stop offset="1" stop-color="#ffcd90"/>
    </linearGradient>
    <linearGradient id="dusk-river" x2="0" y2="1"><stop stop-color="#e0a59b"/><stop offset=".23" stop-color="#8f8fba"/><stop offset="1" stop-color="#345c91"/></linearGradient>
    <linearGradient id="dusk-desk" x2="0.15" y2="1"><stop stop-color="#74483f"/><stop offset=".65" stop-color="#492f3d"/><stop offset="1" stop-color="#2b2537"/></linearGradient>
    <linearGradient id="dusk-pages"><stop stop-color="#ffe2ac"/><stop offset=".48" stop-color="#f5cf8d"/><stop offset=".52" stop-color="#c28856"/><stop offset=".6" stop-color="#f8d8a5"/><stop offset="1" stop-color="#d99865"/></linearGradient>
    <linearGradient id="dusk-lamp" x2=".65" y2="1"><stop stop-color="#ffdd95"/><stop offset=".6" stop-color="#f59d53"/><stop offset="1" stop-color="#b54529"/></linearGradient>
    <linearGradient id="dusk-beam" x2="0" y2="1"><stop stop-color="#fff0ad" stop-opacity=".62"/><stop offset="1" stop-color="#ffb643" stop-opacity="0"/></linearGradient>
    <radialGradient id="dusk-light"><stop stop-color="#ffcc78" stop-opacity=".9"/><stop offset="1" stop-color="#ff8c37" stop-opacity="0"/></radialGradient>
    <radialGradient id="dusk-moonlight"><stop stop-color="#fff4bb" stop-opacity=".3"/><stop offset="1" stop-color="#fff4bb" stop-opacity="0"/></radialGradient>
    <pattern id="dusk-stars" width="270" height="230" patternUnits="userSpaceOnUse"><g fill="#d5e6ff"><circle cx="63" cy="56" r="1.7"/><circle cx="26" cy="165" r="1.1"/><circle cx="171" cy="87" r="1.3"/><circle cx="198" cy="204" r="1.6"/><circle cx="259" cy="122" r="1.2"/><circle cx="89" cy="179" r="1"/><circle cx="213" cy="25" r="1"/><circle cx="138" cy="140" r="1"/></g></pattern>
    <pattern id="dusk-windows" width="36" height="40" patternUnits="userSpaceOnUse"><path fill="#ffd687" d="M3 5h6v9H3zm19 21h6v8h-6z"/><path fill="#4a6086" d="M18 5h9v9h-9zM3 26h9v8H3z"/></pattern>
    <path id="dusk-spark" d="M0-9Q1-1 7 0 1 1 0 9-1 1-7 0-1-1 0-9" fill="#fff4cf"/>
    <g id="dusk-home"><path d="M0 0h49v56H0z" fill="#223c63"/><path d="M0 0h24v56H0z" fill="#324e76"/><path d="M-5 0l17-15h26L55 0z" fill="#192e54"/><path d="M-5 0l17-15L27 0z" fill="#37537c"/><path fill="#ffc587" d="M6 8h4v8H6zm8 0h4v8h-4zm15 10h7v8h-7zM6 30h11v7H6z"/></g>
    <g id="dusk-tree"><path d="M0 0V-85" stroke="#112841" stroke-width="4"/><path d="M0-118l-14 44 6-2-16 32 12-4-20 33 32-6 30 6-17-33 11 4L8-78l6 5z" fill="#112841"/></g>
    <g id="dusk-pageLines" stroke="#af7548" stroke-width="2.2" stroke-linecap="round" opacity=".68"><path d="M0 0q51-9 112 5M-4 10q52-9 124 7M-8 21q52-9 122 6M-11 32q36-9 84 0M-17 50q52-9 131 6M-21 61q50-9 130 7M-24 72q50-9 97 1"/></g>
    <linearGradient id="dusk-haze" x2=".24" y2="1"><stop stop-color="#68f4de" stop-opacity="0"/><stop offset=".6" stop-color="#68f4de" stop-opacity=".12"/><stop offset="1" stop-color="#68f4de" stop-opacity="0"/></linearGradient>
    <linearGradient id="dusk-trail"><stop stop-color="#fff9d6"/><stop offset="1" stop-color="#cffaff" stop-opacity="0"/></linearGradient>
    <linearGradient id="dusk-fur" x2=".2" y2="1"><stop stop-color="#ffce7e"/><stop offset="1" stop-color="#ec824b"/></linearGradient>
    <radialGradient id="dusk-halo"><stop stop-color="#fffce0"/><stop offset=".18" stop-color="#ffed9d" stop-opacity=".88"/><stop offset="1" stop-color="#ffbd61" stop-opacity="0"/></radialGradient>
    <g id="dusk-mote"><circle r="13" fill="url(#dusk-halo)"/><circle r="2.5" fill="#fffad6"/></g>
  </defs>
  <!-- Trời chiều, trăng và những lớp núi bên sông -->
  <path fill="url(#dusk-sky)" d="M0 0h880v748H0z"/>
  <path fill="url(#dusk-haze)" d="M0 215C390 382 550 50 880 75V280C555 199 407 529 0 358Z"/>
  <path fill="url(#dusk-haze)" d="M290 0C360 228 630 190 880 21V177Q515 400 290 0Z"/>
  <path fill="url(#dusk-stars)" opacity=".64" d="M0 0h880v471H0z"/>
  <circle class="moon-halo" cx="657" cy="323" r="205" fill="url(#dusk-moonlight)"/>
  <circle cx="657" cy="323" r="78" fill="url(#dusk-moonlight)"/>
  <circle cx="657" cy="323" r="60" stroke="#fff1cb" stroke-opacity=".20"/>
  <circle cx="657" cy="323" r="49" fill="#ffedbc"/>
  <g fill="#ffdbb7" opacity=".58"><circle cx="641" cy="319" r="8"/><circle cx="650" cy="332" r="4"/><circle cx="669" cy="295" r="6"/></g>
  <g class="starlight"><use href="#dusk-spark" x="498" y="243"/><use href="#dusk-spark" x="768" y="251"/><use href="#dusk-spark" x="809" y="94"/></g>
  <g class="starlight late"><use href="#dusk-spark" x="578" y="154"/><use href="#dusk-spark" x="410" y="357"/><use href="#dusk-spark" x="816" y="312"/></g>
  <g class="meteor" opacity="0"><path d="M531 275l171-95-168 99Z" fill="url(#dusk-trail)"/><use href="#dusk-mote" x="533" y="277"/></g>
  <g class="cloud-bank" fill="#ffd0bb" opacity=".48"><path d="M404 408q62 1 82-11 55-28 111-4 68-4 107 15zM564 364q46-5 85-4 45-15 71-11l25-6q58-10 105 21zM81 429q53-3 100-22 29-11 72 2 20-3 34 4 50 7 91 16z"/><path d="M227 454h222l-52-7-85-2zM589 425h200l-71-4z"/></g>
  <path d="M333 434h175l-60-5-35 1zm188-60h75l-32-3zm197 27h128l-48-4z" fill="#ffdab1" opacity=".59"/>
  <path fill="#777cab" d="M0 493l81-30 86 22 86-28 79 37 74-13 45 9 98-34 39 12 64-19 139 37 89-11v150H0z"/>
  <path fill="#525e90" d="M0 480q103 8 191 45l96 5 85-26 47 13 118-38 58 19 79-29 42 9 91-27 73 12v143H0z"/>
  <path fill="#384e7e" d="M0 438l47 21 37 35 82 11 78 30 89 11 110-4 92-14 87-29 41 9 47-23 30-3 58-26 82-56v169H0z"/>
  <path fill="url(#dusk-river)" d="M0 555h880v184H0z"/>
  <path class="water-light" d="M519 566h159m-99 8h143m-178 10h86m-20 9h117m-255 10h43m65 0h84m-58 10h154m-228 10h61m-35 16h123m-197-43h62" stroke="#ffdab1" stroke-width="3" opacity=".66" stroke-linecap="round"/>
  <g class="evening-birds" stroke="#172c51" stroke-linecap="round" stroke-width="3"><path d="M428 426q12-5 19 5 8-13 22-12M378 402q10-1 17 7 9-12 19-10M479 394q6 0 10 6 4-9 13-8"/></g>
  <!-- Phố ven sông -->
  <path d="M0 550h64v-39h82v34h41v-13h36v18h144v-9h69v21l121 7-141 10 83 10H0z" fill="#263f69"/>
  <g fill="#ffc676"><circle cx="413" cy="555" r="2.6"/><circle cx="433" cy="556" r="2"/><circle cx="462" cy="562" r="2"/><circle cx="470" cy="562" r="2"/><circle cx="565" cy="546" r="2"/><circle cx="546" cy="548" r="2.5"/><circle cx="602" cy="536" r="2"/></g>
  <use href="#dusk-home" x="311" y="546"/><use href="#dusk-home" x="367" y="562"/><use href="#dusk-home" x="422" y="575"/>
  <path fill="#192e51" d="M0 478h45v110h94v-58h83v83h72v-40h80v43h115v36h177v-64h54v-31h45v-64h59v-45h56v340H0z"/>
  <path class="city-lights" fill="url(#dusk-windows)" opacity=".87" d="M144 536h73v79h-73zm158 46h59v51h-59zm420-12h41v63h-41zm48-69h52v129h-52zM393 624h77v38h-77z"/>
  <use href="#dusk-home" x="481" y="629"/><use href="#dusk-home" x="535" y="642"/><use href="#dusk-home" x="629" y="606"/>
  <use href="#dusk-tree" transform="translate(681 712) scale(1.15)"/><use href="#dusk-tree" transform="translate(724 719) scale(1.52)"/><use href="#dusk-tree" transform="translate(768 730) scale(1.72)"/><use href="#dusk-tree" transform="translate(551 737) scale(.74)"/><use href="#dusk-tree" transform="translate(87 708) scale(2.2)"/>
  <path fill="#0c1b32" d="M0 701q102-46 235-25 71-9 186 20 90 31 178-5 149-47 281-48v104H0z"/>
  <path d="M0 722h880v29H0z" fill="#162338"/><path d="M0 722h880" stroke="#69718b" stroke-width="5"/>
  <path fill="#0f2037" d="M0 0h29v737H0zm848 0h32v738h-32zM95 288h15v442H95z"/>
  <!-- Mặt bàn, đèn đọc sách -->
  <path d="M0 744h880v216H0z" fill="url(#dusk-desk)"/>
  <path d="M0 789h880M0 847h880M0 926h880M272 847l-12 79m503-137 9 58" stroke="#302239" stroke-width="4" opacity=".7"/>
  <ellipse cx="372" cy="822" rx="433" ry="162" fill="url(#dusk-light)"/>
  <path d="M373 554 78 839h617L451 589z" fill="url(#dusk-beam)"/>
  <ellipse class="lamp-light" cx="406" cy="571" rx="152" ry="132" fill="url(#dusk-light)"/>
  <g class="dust"><use href="#dusk-mote" x="316" y="719"/><use href="#dusk-mote" x="501" y="697"/><use href="#dusk-mote" x="394" y="656"/></g>
  <g class="dust late"><use href="#dusk-mote" x="366" y="724"/><use href="#dusk-mote" x="456" y="702"/><use href="#dusk-mote" x="272" y="754"/></g>
  <ellipse cx="155" cy="808" rx="120" ry="21" fill="#241f34" opacity=".75"/>
  <path d="M52 790v15c49 23 141 18 181 1v-16z" fill="#111e34"/>
  <ellipse cx="143" cy="789" rx="91" ry="17" fill="#364361"/>
  <ellipse cx="149" cy="785" rx="69" ry="9" fill="#24344c"/>
  <path d="M146 784 88 585l186-162 90 65" stroke="#131e32" stroke-width="23" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M151 779 100 588l177-155 77 55" stroke="#5c647c" stroke-width="5" stroke-linecap="round"/>
  <path d="M153 762 121 587l153-137" stroke="#17273d" stroke-width="6"/>
  <circle cx="90" cy="587" r="22" fill="#242f4b"/><circle cx="90" cy="587" r="10" fill="#ea985c"/>
  <circle cx="275" cy="425" r="17" fill="#273d57"/><circle cx="275" cy="425" r="7" fill="#dda163"/>
  <g transform="translate(385 522) rotate(-32)">
    <rect x="-30" y="-84" width="60" height="59" rx="13" fill="#c46640"/><rect x="-22" y="-84" width="12" height="39" rx="5" fill="#fdb568"/>
    <path d="M-94 43q5-100 94-100T94 43z" fill="url(#dusk-lamp)"/>
    <path d="M-71 12q12-37 47-50" stroke="#ffe5a1" stroke-width="9" stroke-linecap="round"/>
    <ellipse cy="43" rx="94" ry="17" fill="#ffda85"/><ellipse cy="44" rx="82" ry="13" fill="#fff1b4"/>
    <path d="M-27 46a27 27 0 0 0 54 0" fill="#fff7dd"/>
  </g>
  <!-- Mèo ngủ cạnh cửa sổ -->
  <ellipse cx="719" cy="785" rx="148" ry="22" fill="#211e32"/>
  <g class="cat-back">
  <path d="M614 756q8-68 82-82 110-19 143 74 11 37-46 42H644z" fill="#cb7146"/>
  <path d="M637 720q24-54 96-47 77 7 94 66-50-17-76 11-18 21-62 8z" fill="#ed9957"/>
  <path d="M722 674q-7 21 11 40-5-26 8-37m19 4q-5 22 8 33 1-21 9-25" fill="#ad533b"/>
  <path d="M692 676Q750 661 797 702" stroke="#ffd283" stroke-width="4" stroke-linecap="round"/>
  </g>
  <g class="cat-head">
  <path d="M601 713l5-44 32 25q16-4 38 3l34-20-3 52q16 47-49 53-77 2-57-69" fill="url(#dusk-fur)"/>
  <path d="M608 697l2-17 15 14zm79 4 16-12-2 20" fill="#c5654b"/>
  <path d="M639 695l6 19 7-20m6 1 3 16 8-15" fill="#b95238"/>
  <path d="M614 733q8 8 17 1m34 0q9 8 18 0" stroke="#522f34" stroke-width="4" stroke-linecap="round"/>
  <ellipse cx="648" cy="753" rx="30" ry="16" fill="#ffdfac"/><path d="m641 745 7 6 6-6z" fill="#7a4340"/>
  <path d="m614 749-36-6m37 14-31 5m98-12 38-8m-37 14 36 9" stroke="#ffe2bb" stroke-width="2.5" stroke-linecap="round"/>
  <g fill="#dc664b" opacity=".5"><ellipse cx="620" cy="747" rx="9" ry="4"/><ellipse cx="678" cy="747" rx="9" ry="4"/></g>
  </g>
  <g class="cat-tail">
  <path d="M814 752q18 33-67 32l-58-1" stroke="#b05838" stroke-width="26" stroke-linecap="round"/>
  <path d="M705 783h-31" stroke="#ffe3b3" stroke-width="26" stroke-linecap="round"/>
  </g>
  <g class="cat-dream" stroke="#fff2bc" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" opacity="0">
    <path d="M643 648l11-3-8 14 12-3m-4-33 16-4-12 20 17-4"/>
  </g>
  <ellipse cx="627" cy="779" rx="26" ry="11" fill="#ffe3b3"/>
  <g class="firefly"><use href="#dusk-mote" x="554" y="608"/><use href="#dusk-mote" x="171" y="664"/></g>
  <g class="firefly late"><use href="#dusk-mote" x="804" y="616"/><use href="#dusk-mote" x="244" y="606"/></g>
  <!-- Sách, bút, trang vở mở -->
  <path d="M-10 842l203-31 76 60-13 20L0 927" fill="#13243b"/><path d="M-10 845l204-30 64 49-202 38z" fill="#46958b"/>
  <path d="M0 830l197-30 40 35L0 876z" fill="#245777"/><path d="M0 828l195-28 27 25L0 860z" fill="#79b1b3"/>
  <path d="M0 858l221-34-4 16L0 878z" fill="#ffcb87"/>
  <path d="M-8 806l167-27 49 38L-8 848z" fill="#ec9459"/><path d="M0 833l197-29-2 11L0 842z" fill="#ffde9f"/>
  <path d="M249 915q78-22 209 5 103-27 247-5l-66-128q-100-23-186 0-81-29-146-6z" fill="#2b1c32"/>
  <path d="M242 907q95-22 213 7 95-26 237-6l-56-122-337-4z" fill="#236273"/>
  <path d="M251 898q94-23 202 10 99-26 226-9l-49-114q-83-22-176 6-82-28-155-9z" fill="#ba7951"/>
  <path d="M252 886q91-23 202 9 102-31 220-8l-51-111q-85-24-171 9-72-36-151-12z" fill="url(#dusk-pages)"/>
  <path d="M453 786l1 109" stroke="#ad7044" stroke-width="3"/>
  <use href="#dusk-pageLines" transform="translate(313 793)"/><use href="#dusk-pageLines" transform="translate(486 797) skewX(18) rotate(-5)"/>
  <path d="M476 886l7 48 9-11 10 6-10-47z" fill="#de5b43"/>
  <path d="M727 872l55 7 47-62-65-8z" fill="#fac775"/><path d="m727 872 10-13 9 15z" fill="#ffea9e"/>
  <g transform="translate(529 867) rotate(-29)"><path d="M0 0h132v11H0z" fill="#162945"/><path d="M0 1h117v3H0z" fill="#527096"/><path d="M0 0l-18 5 18 6zm119 0h5v11h-5" fill="#e78e43"/><path d="M-22 5l9-2v4z" fill="#291e35"/></g>
</svg>
  </div>
  <button type="button" class="scene-toggle" aria-label="Tạm dừng chuyển động" title="Tạm dừng chuyển động">
    <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">
      <path class="pause-mark" d="M6 4h4v16H6zm8 0h4v16h-4z"/><path class="play-mark" d="M6 3.5v17L20 12z"/>
    </svg>
  </button>`;
}

function bindStudyScene(scene) {
  const button = scene.querySelector('.scene-toggle');
  function pause(value) {
    scene.classList.toggle('is-paused', value);
    const animations = scene.querySelector('.scene-art')?.getAnimations({ subtree:true }) || [];
    for (const animation of animations) value ? animation.pause() : animation.play();
    const action = value ? 'Tiếp tục chuyển động' : 'Tạm dừng chuyển động';
    button.setAttribute('aria-label', action);
    button.title = action;
  }
  try { pause(localStorage.getItem('hcung_scene_paused') === '1'); } catch { /* Không cần bộ nhớ để xem cảnh. */ }
  button.addEventListener('click', () => {
    const paused = !scene.classList.contains('is-paused');
    pause(paused);
    try { localStorage.setItem('hcung_scene_paused', paused ? '1' : '0'); } catch { /* Chỉ áp dụng cho lần mở này. */ }
  });
}

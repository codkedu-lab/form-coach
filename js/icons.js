/* icons.js — one small line-icon set, so every screen speaks the same language. */

const svg = (body, cls = '') => `<svg viewBox="0 0 24 24" class="ico ${cls}" aria-hidden="true">${body}</svg>`;

export const ICONS = {
  chevron: '<path d="M9 5l7 7-7 7"/>',
  swap: '<path d="M4 8h14M14 4l4 4-4 4M20 16H6M10 12l-4 4 4 4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
};
export const icon = (name, cls) => svg(ICONS[name], cls);

/* One picture and one colour per kind of movement. */
const GROUPS = {
  Legs: ['blue', '<circle cx="13" cy="4.6" r="2.1"/><path d="M11 8.5L8 14l7 .6L13.5 21M11.2 9.6L18 10.4"/>'],
  Hinge: ['indigo', '<circle cx="5" cy="8.6" r="2.1"/><path d="M8 9.6l8 .6-1 5.4 1.4 5.4M9.6 10v6.6M6 17.6h7.2"/>'],
  Glutes: ['pink', '<circle cx="4.4" cy="16.4" r="2.1"/><path d="M7.4 16.2L13 11l5.6 1.4L18 19M2.5 20.5h19"/>'],
  Chest: ['red', '<circle cx="19.4" cy="7.6" r="2.1"/><path d="M16.6 9.6L3.5 17.4M15.6 10.4V18M2.5 20.5h19"/>'],
  Back: ['green', '<path d="M3.5 3.5h17M7 3.5l1.6 7.6h6.8L17 3.5M12 11.5v5l-2 4.5M12 16.5l2 4.5"/><circle cx="12" cy="7.4" r="2"/>'],
  Shoulders: ['orange', '<path d="M3 4.4h18M5 2v4.8M19 2v4.8M8 4.6l1 6.4h6l1-6.4M12 11.5v4.7L8.6 21.4M12 16.2l3.4 5.2"/><circle cx="12" cy="7.9" r="1.9"/>'],
  Arms: ['purple', '<path d="M7 7v10M17 7v10M3.8 9.6v4.8M20.2 9.6v4.8M7 12h10"/>'],
  Power: ['yellow', '<path d="M13.4 2.8L5.6 13.4h5.2L10 21.2l8-11h-5.4z"/>'],
  Core: ['teal', '<circle cx="12" cy="12" r="8.4"/><circle cx="12" cy="12" r="3.4"/>'],
  Carry: ['brown', '<path d="M8.6 10C6.6 3 17.4 3 15.4 10"/><circle cx="12" cy="14.8" r="6"/>'],
  Cardio: ['red', '<path d="M12 20S4 15.2 4 9.4A4.2 4.2 0 0 1 12 7.6a4.2 4.2 0 0 1 8 1.8C20 15.2 12 20 12 20z"/>'],
  Other: ['gray', '<path d="M4.5 19.5l1-4L16.4 4.6l3 3L8.5 18.5z"/>'],
};
export const badge = (group) => { const [c, d] = GROUPS[group] || GROUPS.Other; return `<span class="badge c-${c}">${svg(d)}</span>`; };

/* What your picture should look like: you, turned the right way. `wide` = phone on
 * its side. `lying`: 'up' = on your back, 'down' = on your hands. */
export function shotPicture(view, wide = false, lying = '') {
  const person = {
    side: '<circle cx="51" cy="37" r="8.5"/><path d="M59 36.5l3.4 2.4-3.4 1.4z"/><path class="limb" d="M50 53v29M50 82l-1 35h9"/><path class="limb arm" d="M50 57l5 14 9 7"/>',
    front: '<circle cx="50" cy="37" r="8.5"/><path class="limb" d="M50 54v26M40 54h20M44 82l-3 35M56 82l3 35M45 82h10M40 55l-7 24M60 55l7 24"/><circle class="eye" cx="47" cy="36" r="1.3"/><circle class="eye" cx="53" cy="36" r="1.3"/><path class="smile" d="M46.6 40.4q3.4 2.6 6.8 0"/>',
    back: '<circle cx="50" cy="37" r="8.5"/><path class="limb" d="M50 54v26M40 54h20M44 82l-3 35M56 82l3 35M45 82h10M40 55l-7 24M60 55l7 24"/><path class="spine" d="M50 56v22"/>',
  }[view];
  if (wide) {
    const put = lying === 'up' ? 'translate(12 112) rotate(-90) scale(.94)' : lying === 'down' ? 'matrix(0 .94 .94 0 12 6)' : 'translate(35 -12) scale(.8)';
    const body = view === 'front' && !lying ? person.replace('M40 55l-7 24M60 55l7 24', 'M40 54h-26M60 54h26') : person;
    return `<svg viewBox="0 0 150 100" class="shot" role="img" aria-label="Phone laid on its side">
      <rect x="3" y="9" width="144" height="82" rx="15" class="phone"/><path class="corner" d="M27 21h-8v8M123 21h8v8M27 79h-8v-8M123 79h8v-8"/><g class="person" transform="${put}">${body}</g></svg>`;
  }
  return `<svg viewBox="0 0 100 150" class="shot" role="img" aria-label="Your picture should show you ${view === 'side' ? 'from the side' : view === 'front' ? 'from the front' : 'from behind'}, head to feet">
    <rect x="9" y="3" width="82" height="144" rx="15" class="phone"/><path class="floor" d="M21 122h58"/>
    <path class="corner" d="M21 27v-8h8M79 27v-8h-8M21 123v8h8M79 123v8h-8"/><g class="person">${person}</g></svg>`;
}

// The made-up house's Moods (Solbakken), for dev/moods-preview.html and the Looks (dev/variants.js): the Moods
// widget's `/state` answer, each room with its Moods by name and the colours their lights get.
(function () {
  const warm = t => ({ temperature: t });
  const hue = (h, s = 1) => ({ hue: h / 360, saturation: s });
  const ROOMS = [
    { zone: { id: 'liv', name: 'Living room' }, moods: [
      { id: 'm-bright', name: 'Bright', colors: [warm(0.2)] },
      { id: 'm-dinner', name: 'Dinner', colors: [warm(0.8), warm(0.65)] },
      { id: 'm-movie', name: 'Movie night', colors: [hue(255, 0.75), hue(15, 0.75)] },
      { id: 'm-party', name: 'Party', colors: [hue(330), hue(200), hue(90)] },
      { id: 'm-relax', name: 'Relax', colors: [warm(0.85)] }] },
    { zone: { id: 'kit', name: 'Kitchen' }, moods: [
      { id: 'm-breakfast', name: 'Breakfast', colors: [warm(0.55)] },
      { id: 'm-cooking', name: 'Cooking', colors: [warm(0.15)] },
      { id: 'm-nightlight', name: 'Night light', colors: [hue(22, 0.85)] }] },
    { zone: { id: 'bed', name: 'Bedroom' }, moods: [
      { id: 'm-reading', name: 'Reading', colors: [warm(0.6)] },
      { id: 'm-sleep', name: 'Sleep', colors: [hue(232, 0.8)] },
      { id: 'm-wake', name: 'Wake up', colors: [warm(0.9), warm(0.4)] },
      { id: 'm-off', name: 'All off', colors: [] }] },
  ];
  window.mockMoods = { ROOMS, answer: (n = ROOMS.length) => JSON.parse(JSON.stringify(ROOMS.slice(0, n))) };
})();

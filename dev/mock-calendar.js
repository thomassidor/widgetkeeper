// Made-up calendars for the Calendar widget's dev pages and renders (the house "Solbakken"): Family, Work, School, Bins
// and Birthdays, built around today (the renders' fixed clock, or the real one), so the month, the week and the list
// always have something on. `mockCalendar.answer()` is what the app's POST /events answers; `feeds` the settings' feeds.
(() => {
  const pad = n => String(n).padStart(2, '0');
  const key = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const FEEDS = [
    { n: 1, name: 'Family', color: 'blue' },
    { n: 2, name: 'Work', color: 'purple' },
    { n: 3, name: 'School', color: 'orange' },
    { n: 4, name: 'Bins', color: 'green' },
    { n: 5, name: 'Birthdays', color: 'pink' },
  ];
  // [day from today, start "HH:MM" or null for all day, end, title, feed index, location, last day for all-day spans]
  const EVENTS = [
    [-10, '19:00', '21:00', 'Book club', 0, 'Library'],
    [-9, null, null, 'Residual waste', 3],
    [-8, '17:00', '18:00', 'Football', 2, 'Solbakken pitch'],
    [-6, '10:00', '12:00', 'Christmas tree', 0, 'Nursery on Mosevej'],
    [-4, '09:00', '09:15', 'Standup', 1, 'Teams'],
    [-3, '16:30', '17:15', 'Piano', 2, 'Music school'],
    [-2, null, null, 'Paper and cardboard', 3],
    [-1, '08:30', '09:15', 'Dentist', 0, 'Torvet 4'],
    [-1, '17:00', '18:00', 'Football', 2, 'Solbakken pitch'],
    [0, null, null, 'Plastic and metal', 3],
    [0, '09:00', '09:15', 'Standup', 1, 'Teams'],
    [0, '12:00', '13:00', 'Lunch with Mette', 0, 'Café Ellen'],
    [0, '18:00', '19:15', 'Swimming lesson', 2, 'Swimming baths'],
    [0, '19:30', '19:45', 'Pick up Ida', 0],
    [0, '20:00', '22:00', 'Pizza night', 0],
    [1, null, null, 'Grandma, 80', 4],
    [1, '11:00', '14:00', 'Christmas market', 0, 'Town square'],
    [2, '16:00', '17:00', 'Lucia concert', 2, 'Church'],
    [3, '09:00', '09:15', 'Standup', 1, 'Teams'],
    [3, '19:00', '20:30', 'Parents’ evening', 2, 'Room 3B'],
    [4, '16:30', '17:15', 'Piano', 2, 'Music school'],
    [5, null, null, 'Residual waste', 3],
    [5, '12:00', '15:00', 'Team lunch', 1, 'Restaurant Havnen'],
    [6, '17:00', '18:00', 'Football', 2, 'Solbakken pitch'],
    [7, null, null, 'Last school day', 2],
    [8, null, null, 'Holidays', 2, null, 22],
    [10, '07:40', '08:30', 'Flight to Aarhus', 0, 'Terminal 3'],
    [12, null, null, 'Paper and cardboard', 3],
    [13, null, null, 'Christmas Eve', 0],
    [16, null, null, 'Oskar, 9', 4],
    [19, null, null, 'Residual waste', 3],
    [20, '18:00', '23:30', 'New Year’s Eve', 0, 'Mette and Jonas'],
    [24, '09:00', '09:15', 'Standup', 1, 'Teams'],
    [26, null, null, 'Paper and cardboard', 3],
  ];
  const DESCRIPTION = 'Bring the swimming bag and a towel.\nThe lesson is in the small pool.\nhttps://example.com/swimming';
  function answer(base = new Date()) {
    const today = new Date(base.getFullYear(), base.getMonth(), base.getDate());
    const day = n => new Date(today.getFullYear(), today.getMonth(), today.getDate() + n);
    const at = (n, hm) => { const [h, m] = hm.split(':').map(Number); const d = day(n); d.setHours(h, m, 0, 0); return d.getTime(); };
    const events = EVENTS.map(([n, s, e, title, feed, location, last], i) => (s
      ? { uid: `e${i}`, title, location: location || null, description: title === 'Swimming lesson' ? DESCRIPTION : null, allDay: false, start: at(n, s), end: at(n, e), feed }
      : { uid: `e${i}`, title, location: location || null, description: null, allDay: true, start: day(n).getTime(), end: day((last || n) + 1).getTime(), startDate: key(day(n)), endDate: key(day((last || n) + 1)), feed }));
    events.sort((a, b) => a.start - b.start);
    return { language: 'en', feeds: FEEDS.map(f => ({ name: f.name, ok: true })), events };
  }
  window.mockCalendar = { FEEDS, answer };
})();

/* Fictional sample dataset: 34 employees, 4 pods, 25 brands.
 * 20 brands (80%) have one dedicated employee; 5 brands have 2-3 employees.
 * Three employees look after two brands each. Each pod has a floating backup person. */
(function (root) {
  'use strict';
  function make() {
    const db = {
      settings: { maxConsecutive: 6, holidayCountsAsRest: true, maxCoversPerDay: 2, maxProcessesPerDay: 4 },
      holidays: [
        { date: '2026-11-08', name: 'Diwali' },
        { date: '2026-12-25', name: 'Christmas Day' },
        { date: '2027-01-01', name: "New Year's Day" },
        { date: '2027-01-14', name: 'Makar Sankranti' },
        { date: '2027-01-26', name: 'Republic Day' },
      ],
      pods: [], employees: [], brands: [], processes: [], assignments: [], absences: [],
    };
    const ALL = ['CS', 'ACC', 'NDR']; // Retention is a specialist skill only Farhan holds
    const pods = [['alpha', 'Pod Alpha · Beauty and Wellness'], ['bravo', 'Pod Bravo · Food and Home'], ['charlie', 'Pod Charlie · Apparel and Sports'], ['delta', 'Pod Delta · Tech, Pets and Kids']];
    pods.forEach(([id, name]) => db.pods.push({ id, name, leadId: null }));

    const emp = {};
    function E(key, name, pod, extra) {
      const e = Object.assign({ id: 'e_' + key, name, podId: pod, weeklyOffs: 1, preferredOff: [], skills: [], float: false }, extra || {});
      db.employees.push(e); emp[key] = e; return e;
    }
    [
      ['aditi', 'Aditi Rao', 'alpha', { skills: ['CS', 'ACC', 'NDR'] }], ['bhavna', 'Bhavna Shah', 'alpha', { skills: ['CS', 'NDR'] }],
      ['chirag', 'Chirag Patel', 'alpha', { skills: ['CS', 'ACC', 'NDR'], preferredOff: [3] }], ['divya', 'Divya Nair', 'alpha', { skills: ['CS'], preferredOff: [0] }],
      ['farhan', 'Farhan Ali', 'alpha', { skills: ['RET'] }], ['rhea', 'Rhea Kapoor', 'alpha', { skills: ['CS'], preferredOff: [6] }],
      ['imran', 'Imran Sheikh', 'alpha', { skills: ['ACC'] }], ['tanvi', 'Tanvi Joshi', 'alpha', { skills: ['NDR'] }],
      ['zoya', 'Zoya Khan', 'alpha', { skills: ALL, float: true }],
      ['manish', 'Manish Gupta', 'bravo', { skills: ['CS', 'ACC'] }], ['nandini', 'Nandini Iyer', 'bravo', { skills: ['CS', 'NDR', 'ACC'] }],
      ['omkar', 'Omkar Desai', 'bravo', { skills: ['CS', 'ACC'], preferredOff: [2] }], ['sana', 'Sana Mirza', 'bravo', { skills: ['CS'] }],
      ['vikram', 'Vikram Rathod', 'bravo', { skills: ['CS'] }], ['prakash', 'Prakash Menon', 'bravo', { skills: ['CS', 'NDR'] }],
      ['lata', 'Lata Pillai', 'bravo', { skills: ['CS', 'NDR'] }], ['ritesh', 'Ritesh Jain', 'bravo', { skills: ['CS', 'NDR'] }],
      ['yash', 'Yash Verma', 'bravo', { skills: ALL, float: true }],
      ['pooja', 'Pooja Bansal', 'charlie', { skills: ['CS', 'ACC'] }], ['rohan', 'Rohan Mehta', 'charlie', { skills: ['CS', 'ACC'] }],
      ['neha', 'Neha Singh', 'charlie', { skills: ['NDR'] }], ['karan', 'Karan Malhotra', 'charlie', { skills: ['CS'] }],
      ['meera', 'Meera Reddy', 'charlie', { skills: ['CS', 'ACC'] }], ['dev', 'Dev Arora', 'charlie', { skills: ['ACC', 'NDR'] }],
      ['sneha', 'Sneha Kulkarni', 'charlie', { skills: ['CS', 'ACC'], preferredOff: [1] }], ['arjun', 'Arjun Das', 'charlie', { skills: ['CS', 'NDR'] }],
      ['gauri', 'Gauri Bhatt', 'charlie', { skills: ['CS', 'ACC', 'NDR'] }], ['ishaan', 'Ishaan Roy', 'charlie', { skills: ALL, float: true }],
      ['kabir', 'Kabir Sethi', 'delta', { skills: ['CS', 'ACC', 'NDR'] }], ['leena', 'Leena Dsouza', 'delta', { skills: ['CS', 'NDR'], preferredOff: [2] }],
      ['tarun', 'Tarun Kohli', 'delta', { skills: ['CS', 'ACC'] }], ['esha', 'Esha Bose', 'delta', { skills: ['CS', 'ACC'] }],
      ['varun', 'Varun Saxena', 'delta', { skills: ['CS'] }], ['mohit', 'Mohit Anand', 'delta', { skills: ALL, float: true }],
    ].forEach(([k, n, p, x]) => E(k, n, p, x));
    db.pods[0].leadId = emp.aditi.id; db.pods[1].leadId = emp.manish.id; db.pods[2].leadId = emp.pooja.id; db.pods[3].leadId = emp.kabir.id;

    // brand name, [ [process type, calendar, employee keys, minStaff?] ]
    const B = [
      ['Lumora Skincare', [['CS', 'all365', ['aditi']], ['ACC', 'ex_holidays', ['aditi']]]],
      ['Glowbar Cosmetics', [['CS', 'all365', ['bhavna']], ['NDR', 'ex_sun_holidays', ['bhavna']]]],
      ['Bloomtide Candles', [['CS', 'ex_holidays', ['bhavna']]]],
      ['Mintleaf Organics', [['CS', 'ex_holidays', ['chirag']], ['ACC', 'ex_holidays', ['chirag']]]],
      ['Brewbird Coffee', [['CS', 'all365', ['manish']], ['ACC', 'ex_holidays', ['manish']]]],
      ['Verdant Tea', [['CS', 'ex_sun_holidays', ['nandini']]]],
      ['Saffron and Salt', [['CS', 'all365', ['nandini']], ['NDR', 'ex_sun_holidays', ['nandini']]]],
      ['Spicecraft Foods', [['CS', 'all365', ['omkar']], ['ACC', 'ex_holidays', ['omkar']]]],
      ['Oakline Furniture', [['CS', 'ex_sun_holidays', ['prakash']], ['NDR', 'ex_sun_holidays', ['prakash']]]],
      ['Fernwood Home', [['CS', 'ex_holidays', ['lata']]]],
      ['Aquaflow Bottles', [['CS', 'all365', ['ritesh']], ['NDR', 'ex_sun_holidays', ['ritesh']]]],
      ['Kinfolk Apparel', [['CS', 'all365', ['sneha']], ['ACC', 'ex_holidays', ['sneha']]]],
      ['Urbanloom Denim', [['CS', 'ex_holidays', ['arjun']]]],
      ['Nimbus Footwear', [['CS', 'ex_sun_holidays', ['arjun']], ['NDR', 'ex_sun_holidays', ['arjun']]]],
      ['Heritage Handloom', [['CS', 'ex_sun_holidays', ['gauri']]]],
      ['Zenfit Wearables', [['CS', 'all365', ['kabir']], ['ACC', 'ex_holidays', ['kabir']], ['NDR', 'ex_sun_holidays', ['kabir']]]],
      ['Pixelpop Gadgets', [['CS', 'all365', ['leena']], ['NDR', 'ex_sun_holidays', ['leena']]]],
      ['PawNest Pets', [['CS', 'ex_holidays', ['tarun']]]],
      ['TerraKids Toys', [['CS', 'ex_holidays', ['esha']], ['ACC', 'ex_holidays', ['esha']]]],
      ['Quillnest Stationery', [['CS', 'ex_sun_holidays', ['varun']]]],
      // multi-employee brands: separate processes, plus shared processes
      ['Auralux Audio', [['CS', 'all365', ['rhea']], ['ACC', 'ex_holidays', ['imran']], ['NDR', 'ex_sun_holidays', ['tanvi']]]],
      ['Dewdrop Baby Care', [['CS', 'all365', ['divya']], ['RET', 'ex_sun_holidays', ['farhan']]]],
      ['Cartwheel Grocery', [['CS', 'all365', ['sana', 'vikram'], { def: 1, byWeekday: { 5: 2 } }]]],
      ['Velvetique Fashion', [['CS', 'all365', ['pooja', 'rohan']], ['ACC', 'ex_holidays', ['pooja']], ['NDR', 'ex_sun_holidays', ['neha']]]],
      ['Stridewell Sports', [['CS', 'all365', ['karan', 'meera'], { def: 1, byWeekday: { 6: 2 } }], ['ACC', 'ex_holidays', ['dev']], ['NDR', 'ex_sun_holidays', ['dev']]]],
    ];
    const typeName = { CS: 'Customer Support', ACC: 'Abandoned Cart Conversion', NDR: 'Non-Delivery Reports', RET: 'Retention' };
    B.forEach(([bname, procs], bi) => {
      const bid = 'b' + String(bi + 1).padStart(2, '0');
      db.brands.push({ id: bid, name: bname });
      procs.forEach(([type, cal, emps, ms], pi) => {
        const pid = bid + '_' + type.toLowerCase();
        db.processes.push({ id: pid, brandId: bid, name: typeName[type], type, calendar: cal, closedWeekdays: [], closedOnHolidays: true, minStaff: ms || { def: 1, byWeekday: {} } });
        emps.forEach((k) => db.assignments.push({ empId: emp[k].id, processId: pid }));
      });
    });

    let n = 1;
    const A = (k, dates, type) => dates.forEach((d) => db.absences.push({ id: 'a' + n++, empId: emp[k].id, date: d, type: type || 'L' }));
    A('gauri', ['2026-12-01', '2026-12-02', '2026-12-03']);
    A('neha', ['2026-12-07']);
    A('aditi', ['2026-12-10', '2026-12-11']);
    A('karan', ['2026-12-12']);
    A('sana', ['2026-12-14']);
    A('prakash', ['2026-12-18'], 'CO');
    A('farhan', ['2026-12-16']);
    A('leena', ['2026-12-21', '2026-12-22', '2026-12-23']);
    A('ritesh', ['2026-12-24', '2026-12-25', '2026-12-26']);
    return db;
  }
  root.Sample = { make, month: '2026-12' };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.Sample;
})(typeof window !== 'undefined' ? window : globalThis);


// Myanmar calendar shown in every school and tuition calendar (site/Space.html).
// Source of the public holidays: the Union Government list for 2027 (State Gazette, Oct 2026). Eid al-Adha and Deepavali are missing on purpose:
// the government announces those two dates later. New year = add the new gazette list and the next month starts here, then run the hash step.
// Kinds: h = public holiday, m = full moon day (not a day off), s = special day (not a day off). Fifth value = days that belong together.
window.MMCAL = (function () {
  var D = [
    ["2027-01-01", "h", "New Year's Day", "နိုင်ငံတကာ နှစ်သစ်ကူးနေ့", ""],
    ["2027-01-04", "h", "Independence Day", "လွတ်လပ်ရေးနေ့", ""],
    ["2027-01-08", "h", "Karen New Year", "ကရင်နှစ်သစ်ကူးနေ့", ""],
    ["2027-01-22", "m", "Full Moon of Pyatho", "ပြာသိုလပြည့်နေ့", ""],
    ["2027-02-07", "h", "Chinese New Year", "တရုတ်နှစ်သစ်ကူးနေ့", ""],
    ["2027-02-12", "h", "Union Day", "ပြည်ထောင်စုနေ့", ""],
    ["2027-02-13", "s", "Children's Day", "ကလေးများနေ့", ""],
    ["2027-02-21", "m", "Full Moon of Tabodwe", "တပို့တွဲလပြည့်နေ့", ""],
    ["2027-03-01", "h", "Peasants' Day holiday", "တောင်သူလယ်သမားနေ့ ရုံးပိတ်ရက်", "pea"],
    ["2027-03-02", "h", "Peasants' Day", "တောင်သူလယ်သမားနေ့", "pea"],
    ["2027-03-22", "h", "Full Moon of Tabaung", "တပေါင်းလပြည့်နေ့", ""],
    ["2027-03-27", "h", "Armed Forces Day", "တပ်မတော်နေ့", ""],
    ["2027-04-10", "h", "Thingyan holiday", "သင်္ကြန် ရုံးပိတ်ရက်", "thi"],
    ["2027-04-11", "h", "Thingyan holiday", "သင်္ကြန် ရုံးပိတ်ရက်", "thi"],
    ["2027-04-12", "h", "Thingyan holiday", "သင်္ကြန် ရုံးပိတ်ရက်", "thi"],
    ["2027-04-13", "h", "Thingyan Eve", "သင်္ကြန်အကြိုနေ့", "thi"],
    ["2027-04-14", "h", "Thingyan: first day", "သင်္ကြန်အကျနေ့", "thi"],
    ["2027-04-15", "h", "Thingyan: middle day", "သင်္ကြန်အကြတ်နေ့", "thi"],
    ["2027-04-16", "h", "Thingyan: last day", "သင်္ကြန်အတက်နေ့", "thi"],
    ["2027-04-17", "h", "Myanmar New Year's Day (1389)", "မြန်မာနှစ်ဆန်းတစ်ရက်နေ့ (၁၃၈၉)", "thi"],
    ["2027-04-18", "h", "Myanmar New Year holiday", "နှစ်သစ်ကူး ရုံးပိတ်ရက်", "thi"],
    ["2027-04-21", "m", "Full Moon of Tagu", "တန်ခူးလပြည့်နေ့", ""],
    ["2027-05-01", "h", "Labour Day", "အလုပ်သမားနေ့", ""],
    ["2027-05-20", "h", "Full Moon of Kason (Buddha Day)", "ကဆုန်လပြည့် (ဗုဒ္ဓနေ့)", "kas"],
    ["2027-05-21", "h", "Full Moon of Kason holiday", "ကဆုန်လပြည့် ရုံးပိတ်ရက်", "kas"],
    ["2027-06-19", "m", "Full Moon of Nayon", "နယုန်လပြည့်နေ့", ""],
    ["2027-07-03", "s", "Myanmar Women's Day", "မြန်မာအမျိုးသမီးများနေ့", ""],
    ["2027-07-18", "h", "Full Moon of Waso (Dhammasekya Day)", "ဝါဆိုလပြည့် (ဓမ္မစကြာနေ့)", ""],
    ["2027-07-19", "h", "Martyrs' Day", "အာဇာနည်နေ့", ""],
    ["2027-08-17", "m", "Full Moon of Wagaung", "ဝါခေါင်လပြည့်နေ့", ""],
    ["2027-09-15", "m", "Full Moon of Tawthalin", "တော်သလင်းလပြည့်နေ့", ""],
    ["2027-10-14", "h", "Thadingyut holiday", "သီတင်းကျွတ် ရုံးပိတ်ရက်", "tha"],
    ["2027-10-15", "h", "Full Moon of Thadingyut", "သီတင်းကျွတ်လပြည့် (အဘိဓမ္မာနေ့)", "tha"],
    ["2027-10-16", "h", "Thadingyut holiday", "သီတင်းကျွတ် ရုံးပိတ်ရက်", "tha"],
    ["2027-11-13", "h", "Full Moon of Tazaungmone (Tazaungdaing)", "တန်ဆောင်မုန်းလပြည့် (တန်ဆောင်တိုင်)", ""],
    ["2027-11-22", "h", "National Day holiday", "အမျိုးသားနေ့ ရုံးပိတ်ရက်", "nat"],
    ["2027-11-23", "h", "National Day", "အမျိုးသားနေ့", "nat"],
    ["2027-12-13", "m", "Full Moon of Nadaw", "နတ်တော်လပြည့်နေ့", ""],
    ["2027-12-25", "h", "Christmas Day", "ခရစ္စမတ်နေ့", ""],
    ["2027-12-27", "h", "Karen New Year holiday", "ကရင်နှစ်သစ်ကူး ရုံးပိတ်ရက်", "kar"],
    ["2027-12-28", "h", "Karen New Year", "ကရင်နှစ်သစ်ကူးနေ့", "kar"]
  ];
  // First waxing day of each Burmese month: [date, month]
  var M = [["2026-12-10", 9], ["2027-01-08", 10], ["2027-02-07", 11], ["2027-03-08", 12], ["2027-04-07", 1], ["2027-05-06", 2], ["2027-06-05", 3], ["2027-07-04", 4], ["2027-08-03", 5], ["2027-09-01", 6], ["2027-10-01", 7], ["2027-10-30", 8], ["2027-11-29", 9], ["2027-12-28", 10]], LAST = '2027-12-31';
  var EN = ["", "Tagu", "Kason", "Nayon", "Waso", "Wagaung", "Tawthalin", "Thadingyut", "Tazaungmone", "Nadaw", "Pyatho", "Tabodwe", "Tabaung"], MY = ["", "တန်ခူး", "ကဆုန်", "နယုန်", "ဝါဆို", "ဝါခေါင်", "တော်သလင်း", "သီတင်းကျွတ်", "တန်ဆောင်မုန်း", "နတ်တော်", "ပြာသို", "တပို့တွဲ", "တပေါင်း"];
  var by = {}; D.forEach(function (x) { (by[x[0]] = by[x[0]] || []).push({ date: x[0], kind: x[1], en: x[2], my: x[3], group: x[4] }); });
  var dg = function (n) { return String(n).replace(/\d/g, function (d) { return '၀၁၂၃၄၅၆၇၈၉'.charAt(+d); }); };
  var num = function (s) { return Math.round(Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 86400000); };
  return {
    on: function (ds) { return by[ds] || []; },
    all: D.map(function (x) { return { date: x[0], kind: x[1], en: x[2], my: x[3], group: x[4] }; }),
    // Burmese date of a day in 2027, '' outside the range
    burmese: function (ds, my) {
      if (ds < '2027-01-01' || ds > LAST) return '';
      var i = M.length - 1; while (i > 0 && M[i][0] > ds) i--;
      var n = num(ds) - num(M[i][0]) + 1, len = i + 1 < M.length ? num(M[i + 1][0]) - num(M[i][0]) : 30, m = M[i][1], y = ds < '2027-04-17' ? 1388 : 1389;
      if (my) return 'မြန်မာသက္ကရာဇ် ' + dg(y) + ' ခုနှစ်၊ ' + MY[m] + (n === 15 ? 'လပြည့်နေ့' : n === len ? 'လကွယ်နေ့' : n < 15 ? 'လဆန်း ' + dg(n) + ' ရက်' : 'လဆုတ် ' + dg(n - 15) + ' ရက်');
      return EN[m] + (n === 15 ? ' full moon' : n === len ? ' new moon' : n < 15 ? ' waxing ' + n : ' waning ' + (n - 15)) + ', ' + y + ' ME';
    }
  };
})();

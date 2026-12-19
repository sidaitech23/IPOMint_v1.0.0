import assert from 'node:assert/strict';
const MONTH_MAP={jan:0,feb:1,mar:2,apr:3,may:4,jun:5,jul:6,aug:7,sep:8,oct:9,nov:10,dec:11};
const formatIpoDate=d=>[d.getFullYear(),d.getMonth()+1,d.getDate()].join('-');
function parseDateRange(raw) {
  if (!raw || raw === "-" || raw.toUpperCase() === "TBA") {
    return { openDate: "TBA", closeDate: "TBA" };
  }

  // Check for explicit year: "13-16 Jan 2026"
  const mWithYear = raw.trim().match(/^(\d{1,2})-(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/);
  if (mWithYear) {
    const startDay = parseInt(mWithYear[1], 10);
    const endDay = parseInt(mWithYear[2], 10);
    const monthKey = mWithYear[3].toLowerCase().slice(0, 3);
    const endMonthIdx = MONTH_MAP[monthKey];
    const explicitYear = parseInt(mWithYear[4], 10);
    if (endMonthIdx !== undefined) {
      let startMonthIdx = endMonthIdx;
      let startYear = explicitYear;
      if (startDay > endDay) {
        startMonthIdx = endMonthIdx === 0 ? 11 : endMonthIdx - 1;
        startYear = endMonthIdx === 0 ? explicitYear - 1 : explicitYear;
      }
      return {
        openDate: formatIpoDate(new Date(startYear, startMonthIdx, startDay)),
        closeDate: formatIpoDate(new Date(explicitYear, endMonthIdx, endDay)),
      };
    }
  }

  // A yearless calendar row is ambiguous: it may be an archived issue.
  // Never infer an offering year from the ingestion clock. The caller skips
  // unresolved rows; an explicit-year detail/API source must resolve them.
  return { openDate: "TBA", closeDate: "TBA" };
}

for(const x of ['9-13 Jan','13-16 Jan','20-22 Jan','TBA','']) assert.deepEqual(parseDateRange(x),{openDate:'TBA',closeDate:'TBA'});
assert.deepEqual(parseDateRange('13-16 Jan 2026'),{openDate:'2026-1-13',closeDate:'2026-1-16'});
console.log('6 date regression cases passed');

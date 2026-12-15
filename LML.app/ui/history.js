'use strict'
// Desktop release notes, newest first. Android has a separate installation code.
const releases = [['2.0.0', '12-16', 'LML 2.0', ['雙向傳輸佇列、同步歌詞、全寬波浪與歌曲模式。']]]
function showHistory() {
  // Prevent the dialog from restoring focus to the hover-only trigger.
  $('.aboutButton').blur()
  const notes = releases
    .map(
      ([v, date, title, lines], i) =>
        '<article><div class="releaseMeta"><strong>v' +
        esc(v) +
        '</strong>' +
        (i === 0 ? '<span>目前版本</span>' : '') +
        '<time>2026 / ' +
        date.replace('-', ' / ') +
        '</time></div>' +
        '<h3>' +
        esc(title) +
        '</h3><ul>' +
        lines.map((s) => '<li>' + esc(s) + '</li>').join('') +
        '</ul></article>',
    )
    .join('')
  dialog(
    '關於 LML',
    '<div class="history"><div class="historyTitle">Local Music Library　/　版本紀錄</div>' +
      notes +
      '</div>',
  )
  modal.scrollTop = 0
}

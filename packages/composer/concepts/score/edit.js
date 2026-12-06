// The Score as a bench (plan "Evolution of Song", "Learn and Edit", step 15): type a line for a phrase and see its syllables fitted to the notes as the Score would set
// them: on the sixteenth grid, rough syllables in italics, and the Song's age growing on the reciting note where the words outgrow the phrase. The drawing is the Score's own
// page, from the server's answer for the line typed. Nothing here is saved.

function drawEdit(root, data) {
  const phrases = data.lines.map((line) => line.words.map((word) => word.text).join(' '))
  const sampleText = (index) => phrases[index] ?? ''
  const which = el('select', { id: 'bench-phrase' }, ...data.lines.map((_, i) => el('option', { value: i, textContent: `phrase ${i + 1}` })), el('option', { value: 'age', textContent: "the Song's age" }))
  const text = el('input', { id: 'bench-text', type: 'text', className: 'wide', autocomplete: 'off', spellcheck: false })
  const iteration = el('input', { id: 'bench-iteration', type: 'number', min: 1, step: 1, value: 1, className: 'short' })
  const tempo = el('input', { id: 'bench-tempo', type: 'number', min: 20, max: 300, step: 1, value: data.tempo, className: 'short' })
  const bounce = el('input', { id: 'bench-bounce', type: 'range', min: 0, max: 1, step: 0.01, value: 0 })
  const bounceTag = el('span', { id: 'bench-bounce-tag', className: 'hint', textContent: 'hymn (0.00)' })
  const push = el('input', { id: 'bench-push', type: 'range', min: 0, max: 1, step: 0.01, value: 0 })
  const pushTag = el('span', { id: 'bench-push-tag', className: 'hint', textContent: '0.00' })
  const back = el('button', { id: 'bench-sample', type: 'button', textContent: 'Back to the sample' })
  const body = el('div', { id: 'bench-body' })
  const wordsRow = el('label', { id: 'text-row' }, 'The line ', text)
  const ageRow = el('label', { id: 'age-row', hidden: true }, 'Iteration ', iteration)
  const bounceRow = el('label', { id: 'bounce-row' }, 'Bounce ', bounce, ' ', bounceTag)
  const pushRow = el('label', { id: 'push-row' }, 'Push ', push, ' ', pushTag)
  const profileNames = ['hymn', 'lilt', 'trochee', 'stride', 'march', 'gallop', 'fanfare']
  root.replaceChildren(
    el('p', { className: 'hint', textContent: 'A bench: nothing here is saved. A line is fitted to its phrase as the Score would set it; slide Bounce across rhythmic profiles or Push for off-beat anticipations.' }),
    el('div', { className: 'controls' }, el('label', {}, 'For ', which), wordsRow, ageRow, el('label', {}, 'Tempo ', tempo, ' bpm'), bounceRow, pushRow, back),
    body,
  )
  text.value = sampleText(0)

  let asking = 0
  async function show() {
    const age = which.value === 'age'
    wordsRow.hidden = age
    bounceRow.hidden = age
    pushRow.hidden = age
    ageRow.hidden = !age
    const b = Number(bounce.value) || 0
    const p = Number(push.value) || 0
    bounceTag.textContent = `${profileNames[Math.round(b * (profileNames.length - 1))]} (${b.toFixed(2)})`
    pushTag.textContent = p.toFixed(2)
    const mine = ++asking
    const input = age ? { iteration: Number(iteration.value) || 1 } : { index: Number(which.value), text: text.value, bounce: b, push: p }
    const item = await fetch(`/bench/score?tempo=${Number(tempo.value) || data.tempo}`, { method: 'POST', body: JSON.stringify(input) }).then((r) => r.json())
    if (mine !== asking) return
    body.replaceChildren(el('section', { className: 'block-section' }, age ? scoreAge(item, data.scale) : scoreLine(item, data.scale)))
  }
  which.addEventListener('change', () => {
    if (which.value !== 'age') text.value = sampleText(Number(which.value))
    show()
  })
  for (const input of [text, iteration, tempo, bounce, push]) input.addEventListener('input', show)
  back.addEventListener('click', () => {
    which.value = '0'
    text.value = sampleText(0)
    iteration.value = 1
    tempo.value = data.tempo
    bounce.value = '0'
    push.value = '0'
    show()
  })
  show()
}

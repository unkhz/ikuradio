// The page of the Beds in Learn: explains the 10-parameter harmony/counterpoint/choir/melody core
// and lets the scientist hear real choir-only comparison examples immediately on click.

function drawConcept(root, data) {
  const examples = data.examples ?? []
  const stage = el('section', { className: 'block-section stage' })
  let selectedId = examples[4]?.id ?? examples[2]?.id ?? examples[0]?.id ?? null
  const cards = []

  function selectExample(ex, autoPlay = false) {
    selectedId = ex.id
    for (const c of cards) c.classList.toggle('chosen-card', c.dataset.id === selectedId)
    const controls = drawHarmonyStage(stage, {
      guide: ex.guide,
      choir: ex.choir,
      heading: `${ex.title} — ${ex.mode} @ ${ex.tempo} bpm`,
    })
    if (autoPlay && controls?.startPlay) controls.startPlay('choir')
  }

  const exampleGrid = examples.length
    ? el(
        'section',
        { className: 'block-section' },
        el(
          'div',
          { className: 'stage-head' },
          el('h2', { textContent: 'Hear the range: choir-only examples' }),
          el('a', { className: 'chip lit bench-link', href: '/beds/?mode=edit', textContent: 'Explore all sliders in Edit bench →' }),
        ),
        el('p', {
          className: 'facts',
          textContent: 'Six real runs of the melody & harmony engine using only the ten core parameters — from solemn chorale and bright carol to smoky blues and late-night jazz. Click any card to inspect its chords and multi-voice choir roll, or click Hear choir to listen immediately.',
        }),
        el(
          'div',
          { className: 'cards example-cards' },
          ...examples.map((ex) => {
            const m = ex.choir?.metrics
            const hearBtn = el('button', { type: 'button', className: 'chip play-btn primary', textContent: '▶ Hear choir' })
            hearBtn.addEventListener('click', (e) => {
              e.stopPropagation()
              selectExample(ex, true)
            })
            const activePills = [
              ['clarity', ex.clarity],
              ['grounding', ex.grounding],
              ['color', ex.color],
              ['lift', ex.lift],
              ['tension', ex.tension],
              ['bounce', ex.bounce],
              ['leap', ex.leap],
              ['blue', ex.blue],
              ['swing', ex.swing],
              ['push', ex.push],
            ].filter(([, v]) => (v ?? 0) > 0)
            const shownPills = activePills.length ? activePills : [['all parameters', 0]]
            const card = el(
              'article',
              { className: 'card example-card' },
              el('h3', { textContent: ex.title }),
              el('div', { className: 'id', textContent: `${ex.mode} · ${ex.tempo} bpm · ${ex.choir?.profile ?? 'hymn'} · swing ${m?.swingRatio ?? '50/50'}` }),
              el('p', { textContent: ex.note }),
              el(
                'div',
                { className: 'param-pills' },
                ...shownPills.map(([k, v]) => el('span', { className: 'pill', textContent: `${k} ${v}` })),
              ),
              ...(m
                ? [
                    el('div', {
                      className: 'facts',
                      textContent:
                        (m.extendedPct ?? 0) > 0 || (m.bluePct ?? 0) > 0
                          ? `7th/9th ${m.extendedPct}% · blue ${m.bluePct}% · shells ${m.tensionPct}% · push ${m.pushPct}%`
                          : `I/IV/V ${m.primaryPct}% · root bass ${m.rootBassPct}% · hooks ${m.repeatPct + m.triadLeapPct}%`,
                    }),
                  ]
                : []),
              el('div', { className: 'card-actions' }, hearBtn),
            )
            card.dataset.id = ex.id
            card.style.setProperty(
              '--colour',
              ex.id === 'bright-carol' || ex.id === 'smoky-blues'
                ? 'var(--made)'
                : ex.id === 'warm-folk' || ex.id === 'late-jazz'
                  ? 'var(--edits)'
                  : 'var(--shapes)',
            )
            card.addEventListener('click', () => selectExample(ex, false))
            cards.push(card)
            return card
          }),
        ),
      )
    : null

  root.replaceChildren(
    drawCoreReference(),
    ...(exampleGrid ? [exampleGrid] : []),
    stage,
    drawKindsTable(data),
    el(
      'section',
      { className: 'block-section' },
      el('h2', { textContent: 'What is not drawn' }),
      el('p', { className: 'pending', textContent: 'The beds themselves are made by MusicGen, grown from this guide hummed: never from words alone, and never without a guide. They are sound, kept in the Archive, and are not drawn here.' }),
    ),
  )

  if (examples.length) {
    const initial = examples.find((e) => e.id === selectedId) ?? examples[0]
    selectExample(initial, false)
  } else {
    drawHarmonyStage(stage, { guide: data.guide, choir: data.choir, heading: 'The guide a section is grown from' })
  }
}

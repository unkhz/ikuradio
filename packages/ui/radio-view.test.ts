import { describe, expect, it } from 'bun:test'
import { buildCogTrain, cogAnglesAt, counterWheelsOf, sampleBeltPoint, stepRollingDigit } from './public/radio-view.js'

describe('2D dot-matrix radio view kinematics & rolling counter (radio-view.js)', () => {
  it('meshes Gear A and Gear B at exact pitch-circle contact with inverse tooth ratio and phase offset', () => {
    const train = buildCogTrain({ module: 7.2, teethA: 20, teethB: 12, teethC: 16, originX: 500, originY: 200, beltSpan: 300 })

    // Center-to-center distance between A and B equals R_A + R_B exactly
    expect(train.b.x - train.a.x).toBeCloseTo(train.a.r + train.b.r, 9)
    expect(train.b.y).toBe(train.a.y)

    // At thetaA = 0, Gear A has a tooth at contact angle 0 and Gear B has a valley centered at contact angle PI
    const at0 = cogAnglesAt(train, 0)
    const stepB = (Math.PI * 2) / train.b.teeth
    const distFromToothB = (((Math.PI - at0.thetaB) % stepB) + stepB) % stepB
    expect(distFromToothB).toBeCloseTo(stepB / 2, 9)

    // Advancing A by 1 full turn advances B by -teethA/teethB turns and C in B's exact direction at rB/rC
    const atTurn = cogAnglesAt(train, Math.PI * 2)
    expect(atTurn.thetaB - at0.thetaB).toBeCloseTo(-Math.PI * 2 * (20 / 12), 9)
    expect(atTurn.thetaC - at0.thetaC).toBeCloseTo((atTurn.thetaB - at0.thetaB) * (train.b.r / train.c.r), 9)

    // Tangential linear speed at Gear B pitch circle equals Gear C pitch circle equals belt linear travel
    const vB = (atTurn.thetaB - at0.thetaB) * train.b.r
    const vC = (atTurn.thetaC - at0.thetaC) * train.c.r
    expect(vB).toBeCloseTo(vC, 9)
    expect(atTurn.beltTravel).toBeCloseTo(vB, 9)
  })

  it('samples closed belt perimeter continuously around both pulley arcs and tangents', () => {
    const train = buildCogTrain({ module: 4, teethA: 20, teethB: 12, teethC: 16, originX: 200, originY: 100, beltSpan: 200 })
    const start = sampleBeltPoint(train, 0)
    const wrap = sampleBeltPoint(train, train.belt.perimeter)
    expect(start.x).toBeCloseTo(wrap.x, 6)
    expect(start.y).toBeCloseTo(wrap.y, 6)
    expect(train.belt.perimeter).toBeGreaterThan(400)
  })

  it('formats nonillion counter wheels with leading darkened zeros and rolls digits smoothly', () => {
    const wheels = counterWheelsOf('7960', 22)
    expect(wheels).toHaveLength(22)
    expect(wheels.slice(0, 18).every((w) => w.digit === 0 && !w.lit)).toBe(true)
    expect(wheels.slice(18).map((w) => [w.digit, w.lit])).toEqual([
      [7, true],
      [9, true],
      [6, true],
      [0, true],
    ])

    // Smoothly rolls from 9 toward 0 across the wrap boundary
    const mid = stepRollingDigit(9.0, 0, 0.05, 8)
    expect(mid).toBeGreaterThan(9.0)
    expect(mid).toBeLessThan(10.0)
    // Snaps cleanly when within tolerance
    expect(stepRollingDigit(3.998, 4, 0.05, 8)).toBe(4)
  })
})

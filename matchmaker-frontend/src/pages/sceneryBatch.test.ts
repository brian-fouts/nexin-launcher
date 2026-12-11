import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { batchPieces, chunkOf, type Piece } from './sceneryBatch'

describe('scenery batches (shared with the ice games)', () => {
  it('merges pieces into one mesh per chunk and material', () => {
    const g = new THREE.BoxGeometry(1, 1, 1), a = new THREE.MeshStandardMaterial(), b = new THREE.MeshStandardMaterial({ color: '#ff0000' })
    const pieces: Piece[] = []
    for (let i = 0; i < 40; i++) for (const mat of [a, b]) pieces.push({ geo: g, mat, matrix: new THREE.Matrix4().makeTranslation(i * 2, 0, 0), cast: true, receive: true })
    expect(batchPieces(pieces, Infinity).length).toBe(2)
    const chunked = batchPieces(pieces, 20)
    expect(chunked.length).toBe(2 * 4) // x 0..78 in 20 m chunks
    expect(chunked.reduce((s, m) => s + m.geometry.index!.count, 0)).toBe(80 * g.index!.count)
    expect(chunkOf(25, -1, 20)).toEqual([1, -1])
  })
})

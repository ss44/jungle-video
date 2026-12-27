import * as T from 'three'
import type { BoxBuilder } from './concessions'

type ClerkPart = (...args: [...Parameters<BoxBuilder>, geometry?: T.BufferGeometry]) => T.Mesh

export function dressClerk(clerk: T.Group, box: ClerkPart) {
  const oval = new T.SphereGeometry(0.5, 12, 8)
  const skin = '#bf8059',
    hair = '#34202b',
    shirt = '#f7d58e',
    vest = '#243e92',
    trim = '#ffb746',
    pants = '#33344e',
    shoe = '#e9d9bd'

  // Stagger the shoes slightly, with both soles on the carpet.
  for (const side of [-1, 1]) {
    const x = side * 0.115
    const z = side * 0.045
    box(clerk, x, 0.426, z, 0.195, 0.723, 0.218, pants)
    box(clerk, x, 0.066, z + 0.05, 0.189, 0.124, 0.316, shoe, oval)
    box(clerk, x, 0.016, z + 0.05, 0.19, 0.032, 0.31, '#272439')
  }
  box(clerk, 0, 0.798, 0, 0.428, 0.181, 0.268, pants)
  box(clerk, 0, 1.149, 0, 0.465, 0.562, 0.303, vest)
  box(clerk, 0, 1.375, 0.01, 0.47, 0.16, 0.313, vest, oval)
  box(clerk, 0, 1.424, 0, 0.156, 0.14, 0.147, skin)
  box(clerk, 0, 1.264, 0.154, 0.128, 0.251, 0.018, shirt)
  for (const side of [-1, 1]) {
    box(clerk, side * 0.073, 1.372, 0.166, 0.053, 0.117, 0.022, shirt).rotation.z = side * 0.48
    box(clerk, side * 0.269, 1.295, 0, 0.185, 0.285, 0.234, shirt, oval)
  }
  box(clerk, 0.151, 1.3, 0.16, 0.117, 0.051, 0.022, '#fff3d0')
  box(clerk, 0.109, 1.3, 0.174, 0.022, 0.025, 0.008, '#d64f4a')

  // One hand holds a returned VHS across the vest while the other hangs at the side.
  box(clerk, -0.287, 1.137, 0.071, 0.116, 0.219, 0.124, skin, oval).rotation.x = -0.55
  box(clerk, -0.212, 1.109, 0.183, 0.245, 0.114, 0.107, skin, oval).rotation.z = 0.47
  box(clerk, 0.283, 1.016, 0.029, 0.122, 0.369, 0.127, skin, oval).rotation.z = 0.09
  box(clerk, 0.3, 0.851, 0.047, 0.128, 0.157, 0.136, skin, oval)
  box(clerk, -0.132, 1.167, 0.237, 0.245, 0.151, 0.046, '#1c182c').rotation.z = 0.2
  box(clerk, -0.132, 1.167, 0.262, 0.173, 0.066, 0.006, '#fff0c6').rotation.z = 0.2
  box(clerk, -0.086, 1.105, 0.27, 0.104, 0.064, 0.046, skin, oval).rotation.z = 0.25

  const head = new T.Group()
  head.position.y = 1.64
  head.rotation.z = -0.08
  clerk.add(head)
  box(head, 0, 0, 0, 0.373, 0.416, 0.34, skin, oval)
  box(head, 0, 0.079, -0.05, 0.401, 0.347, 0.377, hair, oval)
  box(head, -0.04, 0.161, 0.075, 0.345, 0.14, 0.226, hair, oval).rotation.z = 0.23
  box(head, -0.134, 0.122, 0.145, 0.127, 0.084, 0.086, '#5b3540', oval).rotation.z = 0.47

  for (const side of [-1, 1]) {
    box(head, side * 0.178, -0.026, 0.014, 0.07, 0.097, 0.066, skin, oval)
    box(head, side * 0.077, 0.018, 0.157, 0.029, 0.038, 0.028, hair, oval)
    box(head, side * 0.082, 0.065, 0.164, 0.076, 0.015, 0.013, hair).rotation.z = side * -0.1
    // Gold-rimmed glasses leave the eyes visible.
    for (const rim of [-1, 1]) {
      box(head, side * 0.084, 0.019 + rim * 0.044, 0.173, 0.135, 0.012, 0.016, trim)
      box(head, side * 0.084 + rim * 0.061, 0.019, 0.173, 0.013, 0.081, 0.016, trim)
    }
  }
  box(head, 0, 0.027, 0.175, 0.047, 0.012, 0.018, trim)
  box(head, 0, -0.039, 0.167, 0.06, 0.062, 0.077, skin, oval)
  box(head, 0.014, -0.093, 0.151, 0.081, 0.018, 0.014, '#69383a', oval).rotation.z = 0.12
}

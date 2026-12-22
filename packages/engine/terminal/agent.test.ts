import { describe, expect, it } from 'vitest'

import { parseReply, probeRequest, runRequest, takeReply, type AgentReply } from './agent'
import type { Probe } from './types'

const ok = (...lines: string[]): AgentReply => ({ code: 0, lines })
const failed: AgentReply = { code: 1, lines: [] }

describe('requests to the guest agent', () => {
  it('are one line each, starting with the request id', () => {
    expect(probeRequest('r1', { kind: 'file', path: '/etc/a' })).toBe('r1 file /etc/a\n')
    expect(probeRequest('r2', { kind: 'dir', path: '/var/log' })).toBe('r2 dir /var/log\n')
    expect(probeRequest('r3', { kind: 'disk', mount: '/var/log' })).toBe('r3 disk /var/log\n')
    expect(probeRequest('r4', { kind: 'processes' })).toBe('r4 processes\n')
    expect(probeRequest('r5', { kind: 'listeners' })).toBe('r5 listeners\n')
    expect(probeRequest('r6', { kind: 'crontab', user: 'root' })).toBe('r6 crontab root\n')
    expect(runRequest('r7', 'true; false')).toBe('r7 run true; false\n')
  })

  it('name the repository, then the ref, for the Git probes', () => {
    expect(probeRequest('r1', { kind: 'gitRef', repo: '/r', ref: 'main' })).toBe(
      'r1 gitRef /r main\n'
    )
    expect(
      probeRequest('r2', { kind: 'gitIsAncestor', repo: '/r', ancestor: 'a', descendant: 'b' })
    ).toBe('r2 gitIsAncestor /r a b\n')
    expect(probeRequest('r3', { kind: 'gitShow', repo: '/r', ref: 'main', path: 'app/f' })).toBe(
      'r3 gitShow /r main:app/f\n'
    )
  })
})

describe('takeReply', () => {
  it('waits for the whole frame of its own request', () => {
    expect(takeReply('- READY\r\nr1 BEGIN\r\nhalf', 'r1')).toBeUndefined()
    expect(takeReply('r1 BEGIN\nr1 END 0\n', 'r2')).toBeUndefined()
    expect(takeReply('noise\nr2 BEGIN\r\none\r\ntwo\r\nr2 END 3\r\n', 'r2')).toEqual({
      code: 3,
      lines: ['one', 'two'],
    })
  })

  it('is not fooled by another request’s end line inside the frame', () => {
    expect(takeReply('r2 BEGIN\nr1 END 0\nr2 END 0\n', 'r2')?.lines).toEqual(['r1 END 0'])
  })
})

describe('parseReply', () => {
  it('reads a file: size, inode, mode and content', () => {
    const content = 'rate_limit_per_min = 600\ncafé\n'
    const base64 = btoa(String.fromCharCode(...new TextEncoder().encode(content)))
    const reply = ok('31 265 644', base64.slice(0, 20), base64.slice(20))
    expect(parseReply({ kind: 'file', path: '/x' }, reply)).toEqual({
      kind: 'file',
      exists: true,
      size: 31,
      inode: '265',
      mode: 0o644,
      content,
    })
    expect(parseReply({ kind: 'file', path: '/x' }, failed)).toEqual({
      kind: 'file',
      exists: false,
    })
  })

  it('reads a directory', () => {
    const reply = ok(
      '81a4 7340032 12 /var/log/billing/billing.log',
      '41ed 60 13 /var/log/billing/old logs',
      'a1ff 7 14 /var/log/billing/link',
      'not an entry'
    )
    expect(parseReply({ kind: 'dir', path: '/var/log/billing' }, reply)).toEqual({
      kind: 'dir',
      exists: true,
      entries: [
        { name: 'billing.log', type: 'file', size: 7340032, inode: '12' },
        { name: 'old logs', type: 'dir', size: 60, inode: '13' },
        { name: 'link', type: 'other', size: 7, inode: '14' },
      ],
    })
    expect(parseReply({ kind: 'dir', path: '/nope' }, failed)).toEqual({
      kind: 'dir',
      exists: false,
    })
  })

  it('reads a disk in bytes', () => {
    expect(parseReply({ kind: 'disk', mount: '/var/log' }, ok('4096 8192 2048 2000'))).toEqual({
      kind: 'disk',
      size: 4096 * 8192,
      used: 4096 * 6144,
      available: 4096 * 2000,
    })
    expect(parseReply({ kind: 'disk', mount: '/nope' }, failed)).toEqual({
      kind: 'disk',
      size: 0,
      used: 0,
      available: 0,
    })
  })

  it('joins ps, /proc/<pid>/stat, limits and the cwd and fd links into processes', () => {
    const reply = ok(
      '    1     0 root     /sbin/init',
      '  579     1 root     /usr/local/bin/web --listen 8080 --workers 2',
      '  580   579 root     web: worker',
      '  700     1 nobody   [kthread]',
      'garbage',
      '#stat',
      '1 (init) S 0 1 1 0 -1 4194560 121 8813 0 0 1 79 282 205 20 0 1 0 69 1675264 186',
      '579 (web) S 1 579 579 0 -1 4194368 12 0 0 0 0 3 0 0 20 0 1 0 4738 249856 0',
      '580 (we b) x) S 579 579 579 0 -1 4194368 12 0 0 0 0 3 0 0 20 0 1 0 4740 249856 0',
      'cat: read error',
      '#limits',
      '/proc/1/limits:Max open files            1024                 4096                 files     ',
      '/proc/579/limits:Max open files            64                   4096                 files     ',
      '/proc/580/limits:Max open files            unlimited            unlimited            files     ',
      'grep: nope',
      '#links',
      "'/proc/1/cwd' -> '/'",
      "'/proc/579/cwd' -> '/srv/web'",
      "'/proc/579/fd/0' -> '/dev/null'",
      "'/proc/579/fd/3' -> '/var/log/web/debug.log (deleted)'",
      "stat: can't stat '/proc/640/fd/3': No such file or directory"
    )
    const result = parseReply({ kind: 'processes' }, reply)
    expect(result).toEqual({
      kind: 'processes',
      processes: [
        expect.objectContaining({ pid: 1, ppid: 0, args: '/sbin/init', cwd: '/', startTime: 69 }),
        {
          pid: 579,
          ppid: 1,
          user: 'root',
          args: '/usr/local/bin/web --listen 8080 --workers 2',
          cwd: '/srv/web',
          startTime: 4738,
          nofile: 64,
          openFiles: ['/dev/null', '/var/log/web/debug.log (deleted)'],
        },
        expect.objectContaining({ pid: 580, ppid: 579, startTime: 4740, nofile: Infinity }),
        {
          pid: 700,
          ppid: 1,
          user: 'nobody',
          args: '[kthread]',
          cwd: '',
          startTime: 0,
          nofile: 0,
          openFiles: [],
        },
      ],
    })
    expect(parseReply({ kind: 'processes' }, ok())).toEqual({ kind: 'processes', processes: [] })
  })

  it('reads listening sockets, one entry per process that holds each', () => {
    const reply = ok(
      'LISTEN 0      16     0.0.0.0:8000  0.0.0.0:* users:(("admin",pid=579,fd=3))  ',
      'LISTEN 0      16        [::]:8080     [::]:* users:(("web",pid=10,fd=3),("web",pid=11,fd=3))',
      'LISTEN 0      5            *:9000        *:*',
      ''
    )
    expect(parseReply({ kind: 'listeners' }, reply)).toEqual({
      kind: 'listeners',
      listeners: [
        { proto: 'tcp', address: '0.0.0.0', port: 8000, pid: 579 },
        { proto: 'tcp', address: '[::]', port: 8080, pid: 10 },
        { proto: 'tcp', address: '[::]', port: 8080, pid: 11 },
        { proto: 'tcp', address: '*', port: 9000, pid: 0 },
      ],
    })
  })

  it('reads a crontab, and none for a user without one', () => {
    const probe: Probe = { kind: 'crontab', user: 'root' }
    expect(parseReply(probe, ok('# daily', '0 2 * * * backup'))).toEqual({
      kind: 'crontab',
      lines: ['# daily', '0 2 * * * backup'],
    })
    expect(parseReply(probe, { code: 1, lines: ['crontab: no crontab'] })).toEqual({
      kind: 'crontab',
      lines: [],
    })
  })

  it('reads a commit id, or null for a ref that does not exist', () => {
    const probe: Probe = { kind: 'gitRef', repo: '/r', ref: 'main' }
    const id = '122d37d224c2ad4bb2db8404fbac667067029066'
    expect(parseReply(probe, ok(id))).toEqual({ kind: 'gitRef', commit: id })
    expect(parseReply(probe, failed)).toEqual({ kind: 'gitRef', commit: null })
    expect(parseReply(probe, ok('fatal: not a git repository'))).toEqual({
      kind: 'gitRef',
      commit: null,
    })
    expect(parseReply(probe, ok())).toEqual({ kind: 'gitRef', commit: null })
  })

  it('reads whether one commit is an ancestor of another from the exit code', () => {
    const probe: Probe = { kind: 'gitIsAncestor', repo: '/r', ancestor: 'a', descendant: 'b' }
    expect(parseReply(probe, ok())).toEqual({ kind: 'gitIsAncestor', isAncestor: true })
    expect(parseReply(probe, failed)).toEqual({ kind: 'gitIsAncestor', isAncestor: false })
    expect(parseReply(probe, { code: 128, lines: [] })).toEqual({
      kind: 'gitIsAncestor',
      isAncestor: false,
    })
  })

  it('reads a file at a commit, or null when the commit has no such file', () => {
    const probe: Probe = { kind: 'gitShow', repo: '/r', ref: 'main', path: 'flags.conf' }
    const content = 'gift_cards=on\ncafé=off\n'
    const base64 = btoa(String.fromCharCode(...new TextEncoder().encode(content)))
    expect(parseReply(probe, ok(base64.slice(0, 10), base64.slice(10)))).toEqual({
      kind: 'gitShow',
      content,
    })
    expect(parseReply(probe, ok())).toEqual({ kind: 'gitShow', content: '' })
    expect(parseReply(probe, failed)).toEqual({ kind: 'gitShow', content: null })
  })
})

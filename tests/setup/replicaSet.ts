// A disposable single-node replica set on this machine. Never points at a configured database.
import { MongoMemoryReplSet } from 'mongodb-memory-server'
import type { TestProject } from 'vitest/node'

declare module 'vitest' {
  export interface ProvidedContext {
    mongoUri: string
  }
}

export default async function setup(project: TestProject) {
  const replSet = await MongoMemoryReplSet.create({
    // Test commands allow MongoDB's own fault injection (failCommand).
    replSet: { count: 1, storageEngine: 'wiredTiger', args: ['--setParameter', 'enableTestCommands=1'] },
    // Shared development machines can be slow enough that mongod needs more than the 10s default.
    instanceOpts: [{ launchTimeout: 60_000 }],
  })
  project.provide('mongoUri', replSet.getUri())
  return async () => {
    await replSet.stop()
  }
}

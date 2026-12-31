import {
  addDemoTreatment, admitDemoCase, attachDemoDocument, cancelDemoNotification, closeDemoCase,
  correctDemoDemographics, detachDemoDocument, requeueDemoNotification, reopenDemoCase,
  runDemoScheduler, runDemoWorker, switchDemoRole, transferDemoCase,
} from './actions'
import type { DemoStore } from './storage'
import type { DemoDocument, DemoRole } from './types'

export class BrowserDemoAdapter {
  constructor(private readonly store: DemoStore) {}

  switchRole(role: DemoRole) {
    return this.store.update(state => switchDemoRole(state, role))
  }

  admit(input: Parameters<typeof admitDemoCase>[1]) {
    return this.store.update(state => admitDemoCase(state, input))
  }

  correctDemographics(id: string, patch: Parameters<typeof correctDemoDemographics>[2], reason: string) {
    return this.store.update(state => correctDemoDemographics(state, id, patch, reason))
  }

  addTreatment(id: string, notes: string) {
    return this.store.update(state => addDemoTreatment(state, id, notes))
  }

  transfer(id: string) {
    return this.store.update(state => transferDemoCase(state, id))
  }

  close(id: string, reason: string) {
    return this.store.update(state => closeDemoCase(state, id, reason))
  }

  reopen(id: string, reason: string) {
    return this.store.update(state => reopenDemoCase(state, id, reason))
  }

  attachDocument(id: string, field: DemoDocument['field']) {
    return this.store.update(state => attachDemoDocument(state, id, field))
  }

  detachDocument(documentId: string, reason: string) {
    return this.store.update(state => detachDemoDocument(state, documentId, reason))
  }

  scheduleNotifications() {
    return this.store.update(runDemoScheduler)
  }

  runNotificationWorker() {
    return this.store.update(runDemoWorker)
  }

  cancelNotification(id: string, reason: string) {
    return this.store.update(state => cancelDemoNotification(state, id, reason))
  }

  requeueNotification(id: string, reason: string) {
    return this.store.update(state => requeueDemoNotification(state, id, reason))
  }
}

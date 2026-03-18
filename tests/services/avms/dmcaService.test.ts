import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../../dist-app/db/migrate.js';
import { DMCAService } from '../../../dist-app/src/services/avms/dmcaService.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let dmca: DMCAService;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  dmca = new DMCAService(db, silent);
});

after(() => { db?.close(); });

describe('DMCAService', () => {
  it('fileComplaint creates record', () => {
    const complaint = dmca.fileComplaint('Jane Doe', 'Copyright infringement on my artwork', 'jane@example.com');
    assert.ok(complaint);
    assert.ok(complaint.complaint_id);
    assert.equal(complaint.complainant_name, 'Jane Doe');
    assert.equal(complaint.complainant_email, 'jane@example.com');
    assert.equal(complaint.description, 'Copyright infringement on my artwork');
    assert.equal(complaint.status, 'received');
  });

  it('investigateComplaint sets status to investigating', () => {
    const complaint = dmca.fileComplaint('John Smith', 'Unauthorized use');
    const investigated = dmca.investigateComplaint(complaint.complaint_id);
    assert.equal(investigated.status, 'investigating');
  });

  it('resolveComplaint sets status + resolved_at', () => {
    const complaint = dmca.fileComplaint('Alice', 'IP theft');
    dmca.investigateComplaint(complaint.complaint_id);
    const resolved = dmca.resolveComplaint(complaint.complaint_id, 'upheld');
    assert.equal(resolved.status, 'upheld');
    assert.ok(resolved.resolved_at);
  });

  it('getComplaints filters by status', () => {
    // Clear for clean test
    db.prepare('DELETE FROM avms_dmca_complaints').run();
    dmca.fileComplaint('A', 'desc-a');
    dmca.fileComplaint('B', 'desc-b');
    const c3 = dmca.fileComplaint('C', 'desc-c');
    dmca.investigateComplaint(c3.complaint_id);

    const received = dmca.getComplaints('received');
    assert.equal(received.length, 2);

    const investigating = dmca.getComplaints('investigating');
    assert.equal(investigating.length, 1);

    const all = dmca.getComplaints();
    assert.equal(all.length, 3);
  });
});

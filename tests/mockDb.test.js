import test from 'node:test';
import assert from 'node:assert/strict';

const storage = {};
global.localStorage = {
  getItem(key) {
    return Object.prototype.hasOwnProperty.call(storage, key) ? storage[key] : null;
  },
  setItem(key, value) {
    storage[key] = String(value);
  },
  removeItem(key) {
    delete storage[key];
  },
  clear() {
    Object.keys(storage).forEach((key) => delete storage[key]);
  }
};

const { mockDb } = await import('../src/db/mockDb.js');

const RealDate = global.Date;

function withMockedDate(iso, fn) {
  class MockDate extends RealDate {
    constructor(...args) {
      if (args.length === 0) {
        super(iso);
      } else {
        super(...args);
      }
    }
    static now() {
      return new RealDate(iso).getTime();
    }
  }

  global.Date = MockDate;
  try {
    return fn();
  } finally {
    global.Date = RealDate;
  }
}

test('marks the third scan as late when it happens more than one hour after the lunch-break scan', () => {
  localStorage.clear();
  localStorage.setItem('whitehat_employees_v5', 'true');
  mockDb.saveEmployees([{ id: 'EMP001', name: 'Asha', role: 'Staff', faceEnrolled: true, faceData: Array(128).fill(0.1) }]);
  mockDb.saveLogs([]);

  const descriptor = Array(128).fill(0.1);

  withMockedDate('2024-01-01T09:00:00.000Z', () => {
    mockDb.clockInOut('EMP001', descriptor);
  });

  withMockedDate('2024-01-01T10:00:00.000Z', () => {
    mockDb.clockInOut('EMP001', descriptor);
  });

  withMockedDate('2024-01-01T11:01:00.000Z', () => {
    const third = mockDb.clockInOut('EMP001', descriptor);
    assert.equal(third.success, true);
    assert.equal(third.log.status, 'Late');
  });
});

test('alternates through four scans per day and stops after the fourth ', () => {
  localStorage.clear();
  localStorage.setItem('whitehat_employees_v5', 'true');
  mockDb.saveEmployees([{ id: 'EMP001', name: 'Asha', role: 'Staff', faceEnrolled: true, faceData: Array(128).fill(0.1) }]);
  mockDb.saveLogs([]);

  const descriptor = Array(128).fill(0.1);

  const first = mockDb.clockInOut('EMP001', descriptor);
  assert.equal(first.success, true);
  assert.equal(first.type, 'clock-in');
  assert.equal(first.log.scanCount, 1);
  assert.equal(first.log.lastPunchType, 'check-in');

  const second = mockDb.clockInOut('EMP001', descriptor);
  assert.equal(second.success, true);
  assert.equal(second.type, 'lunch-break');
  assert.equal(second.log.scanCount, 2);
  assert.equal(second.log.lastPunchType, 'lunch-break');
  assert.equal(second.log.attendanceState, 'Active In');
  assert.equal(second.log.scanHistory.length, 2);

  const third = mockDb.clockInOut('EMP001', descriptor);
  assert.equal(third.success, true);
  assert.equal(third.type, 'clock-in');
  assert.equal(third.log.scanCount, 3);
  assert.equal(third.log.lastPunchType, 'check-in');

  const fourth = mockDb.clockInOut('EMP001', descriptor);
  assert.equal(fourth.success, true);
  assert.equal(fourth.type, 'clock-out');
  assert.equal(fourth.log.scanCount, 4);
  assert.equal(fourth.log.lastPunchType, 'check-out');
  assert.equal(Boolean(fourth.log.checkOut), true);
  assert.equal(fourth.log.status, 'Checked Out');

  const fifth = mockDb.clockInOut('EMP001', descriptor);
  assert.equal(fifth.success, false);
  assert.match(fifth.message, /daily scan limit/i);
});

test('adds employee credits and tracks the monthly total', () => {
  localStorage.clear();
  localStorage.setItem('whitehat_employees_v5', 'true');
  mockDb.saveEmployees([{ id: 'EMP001', name: 'Asha', role: 'Staff', faceEnrolled: true, faceData: Array(128).fill(0.1) }]);
  mockDb.saveLogs([]);

  const result = mockDb.addEmployeeCredit('EMP001', 150, 'Excellent service');

  assert.equal(result.success, true);
  assert.equal(result.currentMonthCredits, 150);
  assert.equal(result.employee.creditHistory.length, 1);
  assert.equal(result.employee.creditHistory[0].amount, 150);
  assert.equal(result.employee.creditHistory[0].reason, 'Excellent service');
});

test('detects a company holiday when all employees are absent for a day', () => {
  localStorage.clear();
  localStorage.setItem('whitehat_employees_v5', 'true');
  mockDb.saveEmployees([
    { id: 'EMP001', name: 'Asha', role: 'Staff', faceEnrolled: true, faceData: Array(128).fill(0.1) },
    { id: 'EMP002', name: 'Ravi', role: 'Staff', faceEnrolled: true, faceData: Array(128).fill(0.1) }
  ]);
  mockDb.saveLogs([
    { id: 'LOG-EMP001-2024-01-02', employeeId: 'EMP001', date: '2024-01-02', status: 'Absent', checkIn: null, checkOut: null, workHours: 0, overtimeHours: 0, penaltyDeduction: 0 },
    { id: 'LOG-EMP002-2024-01-02', employeeId: 'EMP002', date: '2024-01-02', status: 'Absent', checkIn: null, checkOut: null, workHours: 0, overtimeHours: 0, penaltyDeduction: 0 }
  ]);

  const holidays = mockDb.getCompanyHolidayDates();

  assert.deepEqual(holidays, ['2024-01-02']);
});

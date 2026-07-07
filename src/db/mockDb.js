// Mock Database Layer utilizing localStorage for White Hat Attendance App

const BRANCHES = [
  "Gudivada Branch"
];

const SHIFTS = {
  standard: {
    id: "standard",
    name: "Pharmacy Shift",
    start: "09:00",
    end: "20:00",
    lateThreshold: "09:15",
    breakStart: "13:00",
    breakEnd: "14:00"
  }
};

const INITIAL_EMPLOYEES = [];

const DEFAULT_SETTINGS = {
  latePenaltyPerMinute: 2, // ₹2 per minute late
  otMultiplier: 1.5,      // 1.5x hourly rate for overtime
  currency: "INR",
  currencySymbol: "₹",
  biometricTolerance: "balanced", // strict, balanced, relaxed
  minQualityThreshold: 70,       // 70% min scanning quality
  autoBoostExposure: true
};

// Generate 30 days of historical logs for 9am-8pm shift (standard 10 hrs work, 1 hr break)
function generateHistoricalLogs() {
  const logs = [];
  const today = new Date();

  for (let i = 30; i >= 1; i--) {
    const logDate = new Date();
    logDate.setDate(today.getDate() - i);
    const dateStr = logDate.toISOString().split("T")[0];

    // Skip Sundays
    if (logDate.getDay() === 0) continue;

    INITIAL_EMPLOYEES.forEach(emp => {
      // 90% attendance rate simulation
      if (Math.random() > 0.1) {
        let checkInTime, checkOutTime;
        let status = "On Time";
        let lateMinutes = 0;
        let penaltyDeduction = 0;
        let overtimeHours = 0;
        let workHours = 10; // Standard shift timing is 9am-8pm (11 hrs total, 10 hrs work)

        // 20% chance of being late
        if (Math.random() < 0.2) {
          const minutesLate = Math.floor(Math.random() * 45) + 15; // 15 to 60 mins late
          checkInTime = `09:${minutesLate < 10 ? '0' + minutesLate : minutesLate}:12`;
          status = "Late";
          lateMinutes = minutesLate;
          penaltyDeduction = minutesLate * DEFAULT_SETTINGS.latePenaltyPerMinute;
          workHours = parseFloat((10 - (minutesLate / 60)).toFixed(2));
        } else {
          // Checked in slightly early or on time
          const min = Math.floor(Math.random() * 15); // 0 to 15 mins before 9
          const hr = min === 0 ? "09:00:00" : `08:${60 - min < 10 ? '0' + (60 - min) : 60 - min}:45`;
          checkInTime = hr.startsWith("09") ? "09:00:05" : hr;
        }

        // Checkout (8:00 PM / 20:00) - 15% chance of overtime
        if (Math.random() < 0.15) {
          const extraHours = Math.floor(Math.random() * 2) + 1; // 1 to 2 hrs
          const extraMins = Math.floor(Math.random() * 60);
          checkOutTime = `${20 + extraHours}:${extraMins < 10 ? '0' + extraMins : extraMins}:00`;
          overtimeHours = parseFloat((extraHours + (extraMins / 60)).toFixed(2));
          workHours += overtimeHours;
        } else {
          // Out on time
          const mins = Math.floor(Math.random() * 10);
          checkOutTime = `20:0${mins}:15`;
        }

        logs.push({
          id: `LOG-${emp.id}-${dateStr}`,
          employeeId: emp.id,
          date: dateStr,
          checkIn: checkInTime,
          checkOut: checkOutTime,
          status: status,
          workHours: workHours,
          overtimeHours: overtimeHours,
          lateMinutes: lateMinutes,
          penaltyDeduction: penaltyDeduction,
          branch: "Gudivada Branch"
        });
      } else {
        // Absent
        logs.push({
          id: `LOG-${emp.id}-${dateStr}`,
          employeeId: emp.id,
          date: dateStr,
          checkIn: null,
          checkOut: null,
          status: "Absent",
          workHours: 0,
          overtimeHours: 0,
          lateMinutes: 0,
          penaltyDeduction: 0,
          branch: "Gudivada Branch"
        });
      }
    });
  }

  return logs;
}

// Helper to initialize local storage
export const initializeDb = () => {
  if (!localStorage.getItem("whitehat_employees_v5")) {
    localStorage.removeItem("whitehat_employees");
    localStorage.removeItem("whitehat_logs");
    localStorage.setItem("whitehat_employees_v5", "true");
  }
  if (!localStorage.getItem("whitehat_employees")) {
    localStorage.setItem("whitehat_employees", JSON.stringify(INITIAL_EMPLOYEES));
  }
  if (!localStorage.getItem("whitehat_logs")) {
    localStorage.setItem("whitehat_logs", JSON.stringify(generateHistoricalLogs()));
  }
  if (!localStorage.getItem("whitehat_settings")) {
    localStorage.setItem("whitehat_settings", JSON.stringify(DEFAULT_SETTINGS));
  }
};

// Database Access Methods
export const mockDb = {
  // Employees
  getEmployees: () => {
    initializeDb();
    return JSON.parse(localStorage.getItem("whitehat_employees"));
  },

  saveEmployees: (employees) => {
    localStorage.setItem("whitehat_employees", JSON.stringify(employees));
  },

  addEmployee: (employee) => {
    const employees = mockDb.getEmployees();
    const newEmp = {
      ...employee,
      id: `EMP${String(employees.length + 1).padStart(3, '0')}`,
      branch: "Gudivada Branch",
      avatar: `https://api.dicebear.com/7.x/adventurer/svg?seed=${encodeURIComponent(employee.name)}`,
      joinedDate: new Date().toISOString().split("T")[0]
    };
    employees.push(newEmp);
    mockDb.saveEmployees(employees);
    return newEmp;
  },

  updateEmployee: (updatedEmp) => {
    const employees = mockDb.getEmployees();
    const index = employees.findIndex(e => e.id === updatedEmp.id);
    if (index !== -1) {
      employees[index] = { ...employees[index], ...updatedEmp, branch: "Gudivada Branch" };
      mockDb.saveEmployees(employees);
      return true;
    }
    return false;
  },

  deleteEmployee: (id) => {
    const employees = mockDb.getEmployees();
    const filtered = employees.filter(e => e.id !== id);
    mockDb.saveEmployees(filtered);
    return true;
  },

  // Logs
  getLogs: () => {
    initializeDb();
    return JSON.parse(localStorage.getItem("whitehat_logs"));
  },

  addEmployeeCredit: (employeeId, amount, reason = 'Manual reward') => {
    const employees = mockDb.getEmployees();
    const employee = employees.find(e => e.id === employeeId);

    if (!employee) {
      return { success: false, message: 'Employee not found.' };
    }

    const safeAmount = Number(amount) || 0;
    if (safeAmount <= 0) {
      return { success: false, message: 'Credit amount must be greater than zero.' };
    }

    const creditEntry = {
      id: `CR-${Date.now()}`,
      amount: safeAmount,
      reason,
      createdAt: new Date().toISOString(),
      month: new Date().toISOString().slice(0, 7)
    };

    const existingCreditHistory = Array.isArray(employee.creditHistory) ? employee.creditHistory : [];
    const updatedEmployee = {
      ...employee,
      creditHistory: [...existingCreditHistory, creditEntry],
      totalCreditsThisMonth: (employee.totalCreditsThisMonth || 0) + safeAmount,
      totalCreditsAllTime: (employee.totalCreditsAllTime || 0) + safeAmount
    };

    const employeeIndex = employees.findIndex(e => e.id === employeeId);
    employees[employeeIndex] = updatedEmployee;
    mockDb.saveEmployees(employees);

    return {
      success: true,
      employee: updatedEmployee,
      currentMonthCredits: updatedEmployee.totalCreditsThisMonth,
      message: `${employee.name} received ${safeAmount} credit(s).`
    };
  },

  getEmployeeMonthlyCredits: (employeeId) => {
    const employees = mockDb.getEmployees();
    const employee = employees.find(e => e.id === employeeId);
    if (!employee) {
      return { success: false, message: 'Employee not found.' };
    }

    const month = new Date().toISOString().slice(0, 7);
    const monthlyEntries = (employee.creditHistory || []).filter(entry => entry.month === month);
    const total = monthlyEntries.reduce((sum, entry) => sum + Number(entry.amount || 0), 0);

    return {
      success: true,
      employeeId,
      month,
      totalCredits: total,
      entries: monthlyEntries
    };
  },

  getCompanyHolidayDates: () => {
    const employees = mockDb.getEmployees();
    const logs = mockDb.getLogs();

    if (!employees.length) {
      return [];
    }

    const datesWithLogs = new Set(logs.map(log => log.date));
    const holidayDates = [];

    datesWithLogs.forEach(date => {
      const dayLogs = logs.filter(log => log.date === date);
      const allAbsent = dayLogs.length > 0 && dayLogs.every(log => (log.status || '').toLowerCase() === 'absent');
      const hasAllEmployees = dayLogs.length >= employees.length;

      if (allAbsent && hasAllEmployees) {
        holidayDates.push(date);
      }
    });

    return holidayDates.sort();
  },

  updateEmployeeCredit: (employeeId, creditId, updates) => {
    const employees = mockDb.getEmployees();
    const employeeIndex = employees.findIndex(e => e.id === employeeId);
    if (employeeIndex === -1) {
      return { success: false, message: 'Employee not found.' };
    }

    const employee = employees[employeeIndex];
    const creditHistory = Array.isArray(employee.creditHistory) ? employee.creditHistory : [];
    const creditIndex = creditHistory.findIndex(entry => entry.id === creditId);

    if (creditIndex === -1) {
      return { success: false, message: 'Credit entry not found.' };
    }

    const previousAmount = Number(creditHistory[creditIndex].amount || 0);
    const nextAmount = Number(updates.amount || 0);

    if (nextAmount <= 0) {
      return { success: false, message: 'Credit amount must be greater than zero.' };
    }

    const updatedEntry = {
      ...creditHistory[creditIndex],
      ...updates,
      amount: nextAmount,
      updatedAt: new Date().toISOString()
    };

    const updatedCreditHistory = [...creditHistory];
    updatedCreditHistory[creditIndex] = updatedEntry;

    const totalCreditsThisMonth = updatedCreditHistory
      .filter(entry => entry.month === new Date().toISOString().slice(0, 7))
      .reduce((sum, entry) => sum + Number(entry.amount || 0), 0);

    const updatedEmployee = {
      ...employee,
      creditHistory: updatedCreditHistory,
      totalCreditsThisMonth,
      totalCreditsAllTime: updatedCreditHistory.reduce((sum, entry) => sum + Number(entry.amount || 0), 0)
    };

    employees[employeeIndex] = updatedEmployee;
    mockDb.saveEmployees(employees);

    return { success: true, employee: updatedEmployee, message: 'Credit updated successfully.' };
  },

  deleteEmployeeCredit: (employeeId, creditId) => {
    const employees = mockDb.getEmployees();
    const employeeIndex = employees.findIndex(e => e.id === employeeId);
    if (employeeIndex === -1) {
      return { success: false, message: 'Employee not found.' };
    }

    const employee = employees[employeeIndex];
    const creditHistory = Array.isArray(employee.creditHistory) ? employee.creditHistory : [];
    const creditEntry = creditHistory.find(entry => entry.id === creditId);

    if (!creditEntry) {
      return { success: false, message: 'Credit entry not found.' };
    }

    const filteredCreditHistory = creditHistory.filter(entry => entry.id !== creditId);
    const totalCreditsThisMonth = filteredCreditHistory
      .filter(entry => entry.month === new Date().toISOString().slice(0, 7))
      .reduce((sum, entry) => sum + Number(entry.amount || 0), 0);

    const updatedEmployee = {
      ...employee,
      creditHistory: filteredCreditHistory,
      totalCreditsThisMonth,
      totalCreditsAllTime: filteredCreditHistory.reduce((sum, entry) => sum + Number(entry.amount || 0), 0)
    };

    employees[employeeIndex] = updatedEmployee;
    mockDb.saveEmployees(employees);

    return { success: true, employee: updatedEmployee, message: 'Credit removed successfully.' };
  },

  saveLogs: (logs) => {
    localStorage.setItem("whitehat_logs", JSON.stringify(logs));
  },

  deleteLog: (id) => {
    const logs = mockDb.getLogs();
    const filtered = logs.filter(l => l.id !== id);
    mockDb.saveLogs(filtered);
    return true;
  },

  clearAllLogs: () => {
    mockDb.saveLogs([]);
    return true;
  },

  // Settings
  getSettings: () => {
    initializeDb();
    return JSON.parse(localStorage.getItem("whitehat_settings"));
  },

  updateSettings: (settings) => {
    localStorage.setItem("whitehat_settings", JSON.stringify(settings));
  },

  getShifts: () => SHIFTS,
  getBranches: () => BRANCHES,

  // Perform a 4-scan daily attendance flow: 1) check-in, 2) check-out, 3) check-in, 4) check-out
  clockInOut: (employeeId, scannedDescriptor) => {
    const employees = mockDb.getEmployees();
    const employee = employees.find(e => e.id === employeeId);

    if (!employee) {
      return { success: false, message: "Employee identity not found." };
    }

    if (!employee.faceEnrolled || !employee.faceData) {
      return { success: false, message: `Face profile not enrolled for ${employee.name || 'employee'}.` };
    }

    let matchDistance = null;
    let matchConfidence = null;

    if (scannedDescriptor) {
      let registeredDescriptor = employee.faceData;
      if (typeof registeredDescriptor === 'string') {
        try {
          registeredDescriptor = JSON.parse(registeredDescriptor);
        } catch (e) {
          return { success: false, message: "Old simulated signature detected. Please re-enroll face in Admin Dashboard." };
        }
      }

      if (!Array.isArray(registeredDescriptor) || registeredDescriptor.length !== 128) {
        return { success: false, message: "Biometric profile is corrupted. Please re-enroll face." };
      }

      let sum = 0;
      for (let i = 0; i < 128; i++) {
        sum += Math.pow((scannedDescriptor[i] || 0) - (registeredDescriptor[i] || 0), 2);
      }
      matchDistance = Math.sqrt(sum);
      matchConfidence = Math.max(0, Math.round((1 - matchDistance) * 100));

      const threshold = 0.45;

      console.log(`[Biometric Auth] Verifying ${employee.name} (${employee.id}): Dist=${matchDistance.toFixed(4)}, Conf=${matchConfidence}%, Threshold=${threshold}`);

      if (matchDistance > threshold) {
        return {
          success: false,
          distance: matchDistance,
          confidence: matchConfidence,
          message: `Biometric conflict: Identity mismatch (Confidence: ${matchConfidence}%).`
        };
      }
    }

    const settings = mockDb.getSettings();
    const logs = mockDb.getLogs();
    const todayStr = new Date().toISOString().split("T")[0];
    const now = new Date();
    const timeStr = now.toTimeString().split(" ")[0];

    const shift = SHIFTS.standard;
    let todayLogIndex = logs.findIndex(l => l.employeeId === employee.id && l.date === todayStr);

    if (todayLogIndex === -1) {
      todayLogIndex = logs.length;
      logs.push({
        id: `LOG-${employee.id}-${todayStr}`,
        employeeId: employee.id,
        date: todayStr,
        checkIn: null,
        checkOut: null,
        status: "Absent",
        workHours: 0,
        overtimeHours: 0,
        lateMinutes: 0,
        penaltyDeduction: 0,
        branch: "Gudivada Branch",
        scanCount: 0,
        lastPunchType: null,
        attendanceState: "Not Started",
        scanHistory: []
      });
    }

    const currentLog = logs[todayLogIndex];
    const nextScanCount = (currentLog.scanCount || 0) + 1;

    if (nextScanCount > 4) {
      return {
        success: false,
        message: `${employee.name} has already reached the daily scan limit for today.`
      };
    }

    const isCheckIn = nextScanCount === 1 || nextScanCount === 3;
    const isLunchBreak = nextScanCount === 2;
    const isCheckout = nextScanCount === 4;

    let status = "Active In";
    let lateMinutes = 0;
    let penaltyDeduction = 0;
    let workHoursTotal = currentLog.workHours || 0;
    let overtimeHours = currentLog.overtimeHours || 0;

    if (isCheckIn) {
      const checkInHour = now.getHours();
      const checkInMin = now.getMinutes();
      const [thresholdHour, thresholdMin] = shift.lateThreshold.split(":").map(Number);
      const [startHour, startMin] = shift.start.split(":").map(Number);
      const thresholdTotal = (thresholdHour * 60) + thresholdMin;
      const checkInTotal = (checkInHour * 60) + checkInMin;
      const startTotal = (startHour * 60) + startMin;

      const isThirdScan = nextScanCount === 3;
      if (isThirdScan && currentLog.scanHistory && currentLog.scanHistory.length > 1) {
        const lunchScan = currentLog.scanHistory.find(entry => entry.step === 2);
        if (lunchScan) {
          const parseClockTime = (value) => {
            const [hours, minutes] = String(value).split(':').map(Number);
            const date = new Date(now);
            date.setHours(hours, minutes, 0, 0);
            return date;
          };
          const lunchTime = parseClockTime(lunchScan.time);
          const currentTime = parseClockTime(timeStr);
          const minutesAfterLunch = (currentTime.getTime() - lunchTime.getTime()) / 60000;

          if (minutesAfterLunch > 60) {
            status = "Late";
            lateMinutes = Math.round(minutesAfterLunch - 60);
            penaltyDeduction = lateMinutes * settings.latePenaltyPerMinute;
          }
        }
      }

      if (!isThirdScan && checkInTotal > thresholdTotal) {
        status = "Late";
        lateMinutes = checkInTotal - startTotal;
        penaltyDeduction = lateMinutes * settings.latePenaltyPerMinute;
      } else if (isThirdScan && status !== 'Late') {
        status = "Active In";
      }

      if (!currentLog.checkIn) {
        currentLog.checkIn = timeStr;
      }
      currentLog.lateMinutes = lateMinutes;
      currentLog.penaltyDeduction = penaltyDeduction;
      currentLog.attendanceState = "Active In";
    } else if (isLunchBreak) {
      currentLog.attendanceState = "Active In";
      status = "Lunch Break";
    } else if (isCheckout) {
      const [inHour, inMin, inSec] = (currentLog.checkIn || "00:00:00").split(":").map(Number);
      const inTimeTotal = (inHour * 60) + inMin + (inSec / 60);
      const outTimeTotal = (now.getHours() * 60) + now.getMinutes() + (now.getSeconds() / 60);

      workHoursTotal = (outTimeTotal - inTimeTotal) / 60;
      if (workHoursTotal > 5) {
        workHoursTotal = Math.max(0, workHoursTotal - 1);
      }
      workHoursTotal = parseFloat(workHoursTotal.toFixed(2));

      if (workHoursTotal > 10) {
        overtimeHours = parseFloat((workHoursTotal - 10).toFixed(2));
      }

      currentLog.checkOut = timeStr;
      currentLog.workHours = workHoursTotal;
      currentLog.overtimeHours = overtimeHours;
      currentLog.attendanceState = "Checked Out";
      status = "Checked Out";
    }

    currentLog.scanCount = nextScanCount;
    currentLog.lastPunchType = isCheckIn ? "check-in" : isLunchBreak ? "lunch-break" : "check-out";
    currentLog.status = status;
    currentLog.scanHistory = [
      ...(currentLog.scanHistory || []),
      {
        step: nextScanCount,
        label: isCheckIn ? (nextScanCount === 1 ? "Check In" : "Check In Again") : isLunchBreak ? "Lunch Break" : "Check Out",
        time: timeStr,
        type: currentLog.lastPunchType
      }
    ];

    logs[todayLogIndex] = currentLog;
    mockDb.saveLogs(logs);

    return {
      success: true,
      type: isCheckIn ? "clock-in" : isLunchBreak ? "lunch-break" : "clock-out",
      employee,
      log: currentLog,
      distance: matchDistance,
      confidence: matchConfidence,
      message: `${isCheckIn ? 'Welcome back' : isLunchBreak ? 'Lunch break logged' : 'Goodbye'}, ${employee.name}! Face matched successfully at ${timeStr.substring(0, 5)} (Confidence: ${matchConfidence}%). ${isCheckout ? `Net Hours: ${workHoursTotal} hrs.` : `Status: ${status}`}`
    };
  }
};

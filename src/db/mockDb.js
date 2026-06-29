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

  // Perform Clock-In / Clock-Out Flow (Biometric Kiosk Logic - 9 AM to 8 PM Pharmacy timing)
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
          // If it was a mock string from the old database state
          return { success: false, message: "Old simulated signature detected. Please re-enroll face in Admin Dashboard." };
        }
      }

      if (!Array.isArray(registeredDescriptor) || registeredDescriptor.length !== 128) {
        return { success: false, message: "Biometric profile is corrupted. Please re-enroll face." };
      }

      // Compute Euclidean Distance
      let sum = 0;
      for (let i = 0; i < 128; i++) {
        sum += Math.pow((scannedDescriptor[i] || 0) - (registeredDescriptor[i] || 0), 2);
      }
      matchDistance = Math.sqrt(sum);
      matchConfidence = Math.max(0, Math.round((1 - matchDistance) * 100));

      const threshold = 0.45; // Strict Euclidean distance threshold (per requirements)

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
    const timeStr = now.toTimeString().split(" ")[0]; // HH:MM:SS

    // Find today's log for this employee
    const todayLogIndex = logs.findIndex(l => l.employeeId === employee.id && l.date === todayStr);

    const shift = SHIFTS.standard;

    if (todayLogIndex === -1 || logs[todayLogIndex].checkIn === null) {
      // Clock In Flow
      let status = "On Time";
      let lateMinutes = 0;
      let penaltyDeduction = 0;

      const checkInHour = now.getHours();
      const checkInMin = now.getMinutes();

      const [thresholdHour, thresholdMin] = shift.lateThreshold.split(":").map(Number);
      const [startHour, startMin] = shift.start.split(":").map(Number);

      const thresholdTotal = (thresholdHour * 60) + thresholdMin;
      const checkInTotal = (checkInHour * 60) + checkInMin;
      const startTotal = (startHour * 60) + startMin;

      if (checkInTotal > thresholdTotal) {
        status = "Late";
        lateMinutes = checkInTotal - startTotal;
        penaltyDeduction = lateMinutes * settings.latePenaltyPerMinute;
      }

      const newLog = {
        id: `LOG-${employee.id}-${todayStr}`,
        employeeId: employee.id,
        date: todayStr,
        checkIn: timeStr,
        checkOut: null,
        status: status,
        workHours: 0,
        overtimeHours: 0,
        lateMinutes: lateMinutes,
        penaltyDeduction: penaltyDeduction,
        branch: "Gudivada Branch"
      };

      if (todayLogIndex !== -1) {
        logs[todayLogIndex] = newLog;
      } else {
        logs.push(newLog);
      }

      mockDb.saveLogs(logs);

      return {
        success: true,
        type: "clock-in",
        employee,
        log: newLog,
        distance: matchDistance,
        confidence: matchConfidence,
        message: `Welcome back, ${employee.name}! Face matched successfully at ${timeStr.substring(0, 5)} (Confidence: ${matchConfidence}%). Status: ${status}`
      };
    } else {
      // Clock Out Flow
      const currentLog = logs[todayLogIndex];

      if (currentLog.checkOut !== null) {
        return {
          success: false,
          message: `${employee.name} is already swiped OUT for today.`
        };
      }

      // Calculate hours worked
      const [inHour, inMin, inSec] = currentLog.checkIn.split(":").map(Number);
      const inTimeTotal = (inHour * 60) + inMin + (inSec / 60);
      const outTimeTotal = (now.getHours() * 60) + now.getMinutes() + (now.getSeconds() / 60);

      let workHoursTotal = (outTimeTotal - inTimeTotal) / 60;
      if (workHoursTotal > 5) {
        workHoursTotal = Math.max(0, workHoursTotal - 1); // 1 hour break deduction
      }

      workHoursTotal = parseFloat(workHoursTotal.toFixed(2));

      // Calculate overtime (standard shift is 10 net hours work, e.g. 9 AM to 8 PM minus 1 hr break)
      let overtimeHours = 0;
      if (workHoursTotal > 10) {
        overtimeHours = parseFloat((workHoursTotal - 10).toFixed(2));
      }

      currentLog.checkOut = timeStr;
      currentLog.workHours = workHoursTotal;
      currentLog.overtimeHours = overtimeHours;

      logs[todayLogIndex] = currentLog;
      mockDb.saveLogs(logs);

      return {
        success: true,
        type: "clock-out",
        employee,
        log: currentLog,
        distance: matchDistance,
        confidence: matchConfidence,
        message: `Goodbye, ${employee.name}! Face matched OUT successfully at ${timeStr.substring(0, 5)} (Confidence: ${matchConfidence}%). Net Hours: ${workHoursTotal} hrs.`
      };
    }
  }
};

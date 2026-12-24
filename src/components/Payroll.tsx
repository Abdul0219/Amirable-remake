import React, { useState } from 'react';
import { Users, CheckCircle2, History } from 'lucide-react';
import { Employee } from '../types';
import { formatCurrency, getDepartments } from '../lib/storage';
import { useDataStore } from '../store/dataStore';
import { useUIStore } from '../store/uiStore';

interface PayrollProps {
  onAddEmployee: (emp: Partial<Employee>) => void;
  onProcessPayroll: () => void;
}

export const Payroll: React.FC<PayrollProps> = ({ onAddEmployee, onProcessPayroll }) => {
  const employees = useDataStore(s => s.employees);
  const payrollRecords = useDataStore(s => s.payrollRecords);
  const showToast = useUIStore(s => s.showToast);

  const departments = getDepartments();

  const [name, setName] = useState('');
  const [position, setPosition] = useState('');
  const [department, setDepartment] = useState(departments[0] || 'Front Desk');
  const [phone, setPhone] = useState('');
  const [salary, setSalary] = useState('');
  const [allowance, setAllowance] = useState('');
  const [taxRate, setTaxRate] = useState('');

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !position.trim()) {
      showToast('Please enter employee name and position.', 'error');
      return;
    }

    onAddEmployee({
      name: name.trim(),
      position: position.trim(),
      department,
      phone,
      salary: salary ? Number(salary) : undefined,
      allowance: allowance ? Number(allowance) : undefined,
      tax_rate: taxRate ? Number(taxRate) : undefined,
      status: 'Active'
    });

    setName('');
    setPosition('');
    setPhone('');
    setSalary('');
    setAllowance('');
    setTaxRate('');
  };

  const latestPeriod = payrollRecords.length > 0
    ? [...payrollRecords].sort((a, b) => b.period.localeCompare(a.period))[0].period
    : null;

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <div className="border-b border-[color:var(--border-beige-light)] pb-3">
        <h1 className="font-serif font-bold text-2xl text-[color:var(--brand)] flex items-center gap-2">
          <Users className="w-6 h-6 text-[color:var(--gold)]" />
          PAYROLL & STAFF MANAGEMENT
        </h1>
        <p className="text-xs text-gray-500 mt-0.5">Hotel staff directory and monthly payroll processing engine</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Add Employee Form */}
        <form onSubmit={handleAddSubmit} className="bg-white p-5 rounded-lg border border-[color:var(--border-beige)] shadow-sm space-y-3 text-xs">
          <h3 className="font-semibold text-xs text-[color:var(--brand)] border-b pb-1">Register New Staff</h3>

          <div>
            <label className="block font-semibold text-gray-700 mb-1" htmlFor="payroll-full-name-0">Full Name *</label>
            <input id="payroll-full-name-0"
              type="text"
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="Employee name"
              className="w-full p-2 border border-gray-300 rounded"
            />
          </div>

          <div>
            <label className="block font-semibold text-gray-700 mb-1" htmlFor="payroll-position-job-title-1">Position / Job Title *</label>
            <input id="payroll-position-job-title-1"
              type="text"
              value={position}
              onChange={e => setPosition(e.target.value)}
              placeholder="e.g. Front Desk Officer"
              className="w-full p-2 border border-gray-300 rounded"
            />
          </div>

          <div>
            <label className="block font-semibold text-gray-700 mb-1" htmlFor="payroll-department-2">Department</label>
            <select id="payroll-department-2"
              value={department}
              onChange={e => setDepartment(e.target.value)}
              className="w-full p-2 border border-gray-300 rounded"
            >
              {departments.map(d => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-semibold text-gray-700 mb-1" htmlFor="payroll-phone-number-3">Phone Number</label>
            <input id="payroll-phone-number-3"
              type="text"
              value={phone}
              onChange={e => setPhone(e.target.value)}
              placeholder="Phone number"
              className="w-full p-2 border border-gray-300 rounded"
            />
          </div>

          <div>
            <label className="block font-semibold text-gray-700 mb-1" htmlFor="payroll-monthly-basic-salary-4">Monthly Basic Salary (₦)</label>
            <input id="payroll-monthly-basic-salary-4"
              type="number"
              min="0"
              value={salary}
              onChange={e => setSalary(e.target.value)}
              placeholder="e.g. 80000"
              className="w-full p-2 border border-gray-300 rounded"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block font-semibold text-gray-700 mb-1" htmlFor="payroll-allowance-5">Allowance (₦)</label>
              <input id="payroll-allowance-5"
                type="number"
                min="0"
                value={allowance}
                onChange={e => setAllowance(e.target.value)}
                placeholder="0"
                className="w-full p-2 border border-gray-300 rounded"
              />
            </div>
            <div>
              <label className="block font-semibold text-gray-700 mb-1" htmlFor="payroll-tax-rate-6">Tax Rate (%)</label>
              <input id="payroll-tax-rate-6"
                type="number"
                min="0"
                max="100"
                value={taxRate}
                onChange={e => setTaxRate(e.target.value)}
                placeholder="0"
                className="w-full p-2 border border-gray-300 rounded"
              />
            </div>
          </div>

          <button
            type="submit"
            className="w-full py-2 bg-[color:var(--brand)] text-white font-bold rounded shadow hover:bg-[color:var(--brand-dark)]"
          >
            ADD EMPLOYEE
          </button>
        </form>

        {/* Staff Table & Run Payroll */}
        <div className="lg:col-span-2 space-y-4">
          <div className="bg-white rounded-lg border border-[color:var(--border-beige)] shadow-sm overflow-hidden p-4 space-y-3">
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="font-semibold text-xs text-[color:var(--brand)]">Active Staff Roster</h3>
              <button
                onClick={onProcessPayroll}
                className="flex items-center gap-1.5 px-4 py-1.5 bg-[color:var(--green)] hover:bg-[color:var(--green-dark)] text-white text-xs font-bold rounded shadow"
              >
                <CheckCircle2 className="w-4 h-4" />
                PROCESS MONTHLY PAYROLL
              </button>
            </div>

            <table className="w-full text-xs text-left">
              <thead className="sticky top-0 z-10 bg-[color:var(--brand)] text-white">
                <tr>
                  <th className="p-2.5">Employee Name</th>
                  <th className="p-2.5">Position</th>
                  <th className="p-2.5">Department</th>
                  <th className="p-2.5 text-right">Salary</th>
                  <th className="p-2.5 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {employees.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-gray-500">
                      No employees registered yet.
                    </td>
                  </tr>
                ) : (
                  employees.map(e => (
                    <tr key={e.id} className="hover:bg-[color:var(--surface-cream)]">
                      <td className="p-2.5 font-bold text-[color:var(--brand)]">{e.name}</td>
                      <td className="p-2.5 font-medium">{e.position}</td>
                      <td className="p-2.5">{e.department}</td>
                      <td className="p-2.5 text-right font-medium">
                        {e.salary ? formatCurrency(e.salary) : '-'}
                      </td>
                      <td className="p-2.5 text-center">
                        <span className="px-2 py-0.5 rounded text-xs font-bold bg-[color:var(--surface-cream)] text-[color:var(--green)] uppercase">
                          {e.status}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Payroll History */}
          <div className="bg-white rounded-lg border border-[color:var(--border-beige)] shadow-sm overflow-hidden p-4 space-y-3">
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="font-semibold text-xs text-[color:var(--brand)] flex items-center gap-1.5">
                <History className="w-3.5 h-3.5 text-[color:var(--gold)]" />
                Payroll History
              </h3>
              {latestPeriod && (
                <span className="text-xs text-gray-500 font-semibold">Latest Run: {latestPeriod}</span>
              )}
            </div>

            {payrollRecords.length === 0 ? (
              <p className="text-xs text-gray-500 text-center py-6">
                No payroll has been processed yet. Click &quot;PROCESS MONTHLY PAYROLL&quot; to run a payroll cycle.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="sticky top-0 z-10 bg-[color:var(--brand)] text-white">
                    <tr>
                      <th className="p-2">Period</th>
                      <th className="p-2">Employee</th>
                      <th className="p-2 text-right">Gross Pay</th>
                      <th className="p-2 text-right">Deductions</th>
                      <th className="p-2 text-right">Net Pay</th>
                      <th className="p-2 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {payrollRecords.map(r => (
                      <tr key={r.id} className="hover:bg-[color:var(--surface-cream)]">
                        <td className="p-2 font-mono text-xs">{r.period}</td>
                        <td className="p-2 font-semibold">{r.employee_name}</td>
                        <td className="p-2 text-right">{formatCurrency(r.gross_pay)}</td>
                        <td className="p-2 text-right text-red-600">-{formatCurrency(r.deductions)}</td>
                        <td className="p-2 text-right font-bold text-[color:var(--green)]">{formatCurrency(r.net_pay)}</td>
                        <td className="p-2 text-center">
                          <span className="px-2 py-0.5 rounded text-xs font-bold bg-[color:var(--surface-cream)] text-[color:var(--green)] uppercase">
                            {r.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

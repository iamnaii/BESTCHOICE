import type { OwnerDeviceActivity, OwnerEmployeeSales, OwnerPeriod } from '@installment/shared';
import { Unavailable } from './OwnerDetails';
import {
  employeeLabel,
  ownerPeriodLabel,
  visibleOwnerPeriods,
  type LegacyHistory,
} from './owner-home';
import { LegacyFootnote, LegacyPeriodLabel } from './LegacyHistory';

const mobileRow =
  'grid grid-cols-[minmax(0,1.3fr)_minmax(0,.7fr)_minmax(0,1fr)] items-baseline sm:table-row';

export function EmployeeSales({
  sales,
  periods,
  retry,
  legacy,
}: {
  sales?: { employeesByPeriod: Record<OwnerPeriod, OwnerEmployeeSales[]> };
  periods?: OwnerDeviceActivity['periods'];
  retry: () => void;
  /** Tooltify history before the cutover (`OwnerHomeResponse.legacyHistory`). */
  legacy?: LegacyHistory;
}) {
  const legacyPeriods = legacy?.periods ?? [];
  const fullPrior = !!periods && periods.previousToDate.end === periods.previousMonth.end;
  const byPeriod = sales?.employeesByPeriod;
  return (
    <section
      id="employee-sales"
      aria-labelledby="employee-sales-title"
      className="overflow-hidden rounded-xl border border-border bg-card"
    >
      <h2 id="employee-sales-title" className="px-3 py-3 font-semibold sm:px-5">
        ยอดขายรายพนักงาน
      </h2>
      {!byPeriod ? (
        <div className="px-3 pb-3 sm:px-5">
          <Unavailable retry={retry}>โหลดยอดขายรายพนักงานไม่ได้</Unavailable>
        </div>
      ) : (
        <table
          role="table"
          aria-labelledby="employee-sales-title"
          className="block w-full table-fixed border-collapse text-sm sm:table"
        >
          <thead
            role="rowgroup"
            className="block border-y border-border bg-muted/40 text-xs text-muted-foreground sm:table-header-group"
          >
            <tr role="row" className={mobileRow}>
              <th
                role="columnheader"
                scope="col"
                className="sr-only sm:not-sr-only sm:w-[30%] sm:px-5 sm:py-2 sm:text-left"
              >
                ช่วงเวลา
              </th>
              <th
                role="columnheader"
                scope="col"
                className="px-3 py-2 text-left sm:w-[32%] sm:px-4"
              >
                พนักงาน
              </th>
              <th role="columnheader" scope="col" className="px-2 py-2 text-right sm:px-4">
                จำนวนเครื่อง
              </th>
              <th role="columnheader" scope="col" className="px-3 py-2 text-right sm:px-4">
                ยอดขายสุทธิ (บาท)
              </th>
            </tr>
          </thead>
          {visibleOwnerPeriods(fullPrior).map(({ key, label }) => {
            // Old-system history of this pre-cutover period could not be read: show no partial list.
            const failed = !!legacy?.unavailable?.includes(key);
            const employees = failed ? [] : byPeriod[key];
            const units = employees.reduce((sum, employee) => sum + employee.units, 0);
            const amount =
              employees.reduce((sum, employee) => sum + Math.round(employee.amount * 100), 0) / 100;
            return (
              <tbody
                key={key}
                role="rowgroup"
                aria-label={label}
                className={
                  'block border-t border-border sm:table-row-group ' +
                  (key === 'monthToDate' ? 'bg-accent/60' : '')
                }
              >
                <tr role="row" className={mobileRow}>
                  <th
                    role="rowheader"
                    scope="rowgroup"
                    rowSpan={1 + employees.length}
                    className="col-span-3 px-3 pb-1 pt-3 text-left align-top font-semibold sm:px-5 sm:py-3"
                  >
                    {label}
                    {periods && (
                      <span className="ml-2 inline-block text-xs font-normal text-muted-foreground sm:ml-0 sm:mt-1 sm:block">
                        {ownerPeriodLabel(periods[key], key !== 'previousMonth')}
                      </span>
                    )}
                    {legacyPeriods.includes(key) && <LegacyPeriodLabel />}
                  </th>
                  {failed ? (
                    <td role="cell" colSpan={3} className="col-span-3 px-3 py-2 sm:px-4">
                      <Unavailable retry={retry}>โหลดยอดขายช่วงนี้ไม่ได้</Unavailable>
                    </td>
                  ) : (
                    <>
                      <th
                        role="rowheader"
                        scope="row"
                        className="px-3 py-2 text-left font-medium sm:px-4"
                      >
                        {employees.length ? 'รวม' : 'ไม่มีรายการขาย'}
                      </th>
                      <td
                        role="cell"
                        className="px-2 py-2 text-right font-semibold tabular-nums sm:px-4"
                      >
                        {units.toLocaleString('th-TH')}
                      </td>
                      <td
                        role="cell"
                        className="px-3 py-2 text-right font-semibold tabular-nums sm:px-4"
                      >
                        {amount.toLocaleString('th-TH')}
                      </td>
                    </>
                  )}
                </tr>
                {employees.map((employee) => (
                  <tr role="row" key={employee.id} className={mobileRow}>
                    <th
                      role="rowheader"
                      scope="row"
                      className="px-3 py-1.5 text-left font-normal [overflow-wrap:anywhere] sm:px-4"
                    >
                      {employeeLabel(employee)}
                    </th>
                    <td role="cell" className="px-2 py-1.5 text-right tabular-nums sm:px-4">
                      {employee.units.toLocaleString('th-TH')}
                    </td>
                    <td role="cell" className="px-3 py-1.5 text-right tabular-nums sm:px-4">
                      {employee.amount.toLocaleString('th-TH')}
                    </td>
                  </tr>
                ))}
              </tbody>
            );
          })}
        </table>
      )}
      {byPeriod && legacyPeriods.length > 0 && (
        <LegacyFootnote className="border-t border-border px-3 py-3 sm:px-5" />
      )}
    </section>
  );
}

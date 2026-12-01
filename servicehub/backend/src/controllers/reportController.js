import * as dashboardService from '../services/dashboardService.js';
import * as reportService from '../services/reportService.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const dashboard = asyncHandler(async (req, res) => {
  res.json(await dashboardService.dashboard(req.user, req.query));
});

// Mesmo relatório em dois formatos: JSON (para telas) ou CSV (arquivo para baixar).
const send = (build) =>
  asyncHandler(async (req, res) => {
    const report = await build(req.user, req.query);
    if (req.query.format === 'csv') {
      res.set('Content-Type', 'text/csv; charset=utf-8');
      res.set('Content-Disposition', `attachment; filename="${report.filename}"`);
      res.set('Cache-Control', 'no-store'); // dados financeiros: não guardar em cache
      return res.send(report.csv());
    }
    res.json({ totals: report.totals, data: report.data });
  });

export const appointmentsReport = send(reportService.appointmentsReport);
export const paymentsReport = send(reportService.paymentsReport);
export const expensesReport = send(reportService.expensesReport);

import {taxPage,reportsPage} from './final.js';
import {savingsPage,billsPage,debtsPage,portfolioPage,calculatorsPage} from './planning.js';
import {overviewPage,accountsPage,transactionsPage,budgetsPage,organizePage} from './core.js';
import { el, box, row, card, grid, btn, h2, muted, metric, metrics, progress, today, sum, input, select, page, money, table, notice, download } from '../../core/ui.js';
import { recordList, recordEditor } from '../../core/records.js';
export default { id: 'finance', code: 'NF', name: 'VEYLQON Finance', color: '#06b6d4', description: 'Understand and manage money', sections: [['hub','Financial Overview',overviewPage],['accounts','Accounts',accountsPage],['transactions','Transactions',transactionsPage],['budgets','Budgets',budgetsPage],['organize','Categories & Imports',organizePage], ['savings','Savings Goals',savingsPage],['bills','Bills & Subscriptions',billsPage],['debt','Debt Manager',debtsPage],['invest','Portfolio',portfolioPage], ['tax', 'Tax Organizer', taxPage], ['calc', 'Calculators', calculatorsPage], ['reports', 'Financial Analytics', reportsPage]] };

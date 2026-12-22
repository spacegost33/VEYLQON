import {invoicesPage,splitsPage} from './documents.js';
import {page,muted,money,card,h2,notice} from '../../core/ui.js';
import {recordList} from '../../core/records.js';
import {payHub,scanPage,sendPage,banksPage,receivePage,historyPage} from './payments.js';
export default {hiddenSections:['wallet'], id:'pay',code:'NP',name:'VEYLQON Pay',color:'#14b8a6',description:'QR inspection and recorded payments',sections:[['hub','Payment Hub',payHub],['scan','Scan QR',scanPage],['send','Send Money',sendPage],['banks','Bank Accounts',banksPage],['receive','Receive / My QR',receivePage],['history','Payment History',historyPage],['invoice','Invoices & Requests',invoicesPage],['split','Split Bills',splitsPage],['wallet','Wallet & Transfers',()=>page('Wallet','Deferred.',card(h2('Wallet not activated'),notice('No stored funds or synthetic balances.')))]]};

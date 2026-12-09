/**
 * Stock journal backup — install in the Google Sheets Apps Script project.
 * No browser token, no public repository writes, no changes to primary saving.
 * Required Script Properties: STOCK_BACKUP_REPO, STOCK_BACKUP_TOKEN,
 * STOCK_BACKUP_TABS (JSON array of exact data tab names).
 * Optional: STOCK_BACKUP_SPREADSHEET_ID (set automatically by install when bound).
 */
function stockBackupConfig_() {
  var p=PropertiesService.getScriptProperties();
  var repo=(p.getProperty('STOCK_BACKUP_REPO')||'').trim();
  var token=(p.getProperty('STOCK_BACKUP_TOKEN')||'').trim();
  var id=(p.getProperty('STOCK_BACKUP_SPREADSHEET_ID')||'').trim();
  var tabs;
  try { tabs=JSON.parse(p.getProperty('STOCK_BACKUP_TABS')||'[]'); }
  catch(e) { throw Error('STOCK_BACKUP_TABS must be a JSON array of sheet names.'); }
  if(!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)||!token||!id||
     !Array.isArray(tabs)||!tabs.length||tabs.some(function(t){return typeof t!=='string'||!t.trim();})||
     new Set(tabs).size!==tabs.length) throw Error('Configure backup Script Properties first.');
  if(repo.toLowerCase()==='jobumrae/my-stock') throw Error('The public app repository is forbidden as a backup target.');
  return {props:p,repo:repo,token:token,id:id,tabs:tabs};
}
function stockBackupApi_(cfg,method,path,payload) {
  var options={method:method,headers:{Authorization:'Bearer '+cfg.token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'},muteHttpExceptions:true,followRedirects:false};
  if(payload!==undefined){options.contentType='application/json';options.payload=JSON.stringify(payload);}
  var response=UrlFetchApp.fetch('https://api.github.com/repos/'+cfg.repo+path,options);
  var status=response.getResponseCode();
  // Never log response bodies, tokens, or financial values.
  if(status<200||status>=300){if(status===404)return {status:404};throw Error('GitHub backup API failed: HTTP '+status);}
  return {status:status,data:JSON.parse(response.getContentText())};
}
function stockBackupSnapshot_(cfg){
  var ss=SpreadsheetApp.openById(cfg.id);
  var sheets=cfg.tabs.map(function(name){
    var sh=ss.getSheetByName(name);
    if(!sh) throw Error('A configured backup tab does not exist.');
    var rows=sh.getLastRow(),cols=sh.getLastColumn();
    if(!rows||!cols) return {name:name,rows:0,columns:0,values:[],formulas:[]};
    var range=sh.getRange(1,1,rows,cols);
    return {name:name,rows:rows,columns:cols,values:range.getValues().map(function(row){return row.map(function(v){return v instanceof Date?{type:'date',iso:v.toISOString()}:v;});}),formulas:range.getFormulas()};
  });
  return JSON.stringify({schemaVersion:1,timeZone:ss.getSpreadsheetTimeZone(),sheets:sheets});
}
function backupStockJournalToGitHub(){
  var lock=LockService.getScriptLock();
  if(!lock.tryLock(20000)) return;
  var props=PropertiesService.getScriptProperties();
  try {
    var cfg=stockBackupConfig_();
    var info=stockBackupApi_(cfg,'get','');
    // Fail closed: even a previously private repository must be rechecked.
    if(info.status!==200||info.data.private!==true||info.data.visibility!=='private'||info.data.archived)
      throw Error('Backup target must be an accessible, non-archived PRIVATE repository.');
    var branch=info.data.default_branch;
    if(!branch) throw Error('Initialize the private backup repository with a README first.');
    SpreadsheetApp.flush();
    var snapshot=stockBackupSnapshot_(cfg);
    var bytes=Utilities.newBlob(snapshot,'application/json').getBytes();
    if(bytes.length>900000) throw Error('Snapshot exceeds the configured 900 KB safety limit.');
    var digest=Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,bytes));
    var path='/contents/stock-journal-backup.json';
    var existing=stockBackupApi_(cfg,'get',path+'?ref='+encodeURIComponent(branch));
    if(existing.status!==200&&existing.status!==404) throw Error('Backup file lookup failed.');
    if(existing.status===200){
      if(existing.data.type!=='file'||!existing.data.sha) throw Error('Invalid backup target file.');
      if(existing.data.encoding==='base64'&&existing.data.content){
        var old=Utilities.base64Decode(existing.data.content.replace(/\s/g,''));
        var oldDigest=Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,old));
        if(oldDigest===digest){
          props.setProperty('STOCK_BACKUP_LAST_STATUS','unchanged');
          props.setProperty('STOCK_BACKUP_LAST_CHECK',new Date().toISOString());
          return;
        }
      }
    }
    // Recheck visibility just before writing.
    var check=stockBackupApi_(cfg,'get','');
    if(check.status!==200||check.data.private!==true||check.data.visibility!=='private') throw Error('Repository privacy check failed.');
    var payload={message:'Backup stock journal snapshot '+new Date().toISOString(),content:Utilities.base64Encode(bytes),branch:branch};
    if(existing.status===200) payload.sha=existing.data.sha;
    var saved=stockBackupApi_(cfg,'put',path,payload);
    if(saved.status!==200&&saved.status!==201) throw Error('Backup write failed.');
    if(!saved.data||!saved.data.commit||!saved.data.commit.sha) throw Error('Backup commit was not confirmed.');
    props.setProperty('STOCK_BACKUP_LAST_SUCCESS',new Date().toISOString());
    props.setProperty('STOCK_BACKUP_LAST_STATUS','success');
    props.setProperty('STOCK_BACKUP_LAST_CHECK',new Date().toISOString());
  }catch(e){
    props.setProperty('STOCK_BACKUP_LAST_STATUS','error');
    props.setProperty('STOCK_BACKUP_LAST_CHECK',new Date().toISOString());
    throw e;
  }finally{lock.releaseLock();}
}
function installStockJournalBackup(){
  var p=PropertiesService.getScriptProperties();
  if(!p.getProperty('STOCK_BACKUP_SPREADSHEET_ID')){
    var ss=SpreadsheetApp.getActiveSpreadsheet();
    if(!ss) throw Error('Set STOCK_BACKUP_SPREADSHEET_ID or use a bound Sheets script.');
    p.setProperty('STOCK_BACKUP_SPREADSHEET_ID',ss.getId());
  }
  // Do not install a recurring trigger until the first backup has succeeded.
  backupStockJournalToGitHub();
  ScriptApp.getProjectTriggers().forEach(function(t){
    if(t.getHandlerFunction()==='backupStockJournalToGitHub') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('backupStockJournalToGitHub').timeBased().everyMinutes(5).create();
}
function stopStockJournalBackup(){
  ScriptApp.getProjectTriggers().forEach(function(t){
    if(t.getHandlerFunction()==='backupStockJournalToGitHub') ScriptApp.deleteTrigger(t);
  });
}

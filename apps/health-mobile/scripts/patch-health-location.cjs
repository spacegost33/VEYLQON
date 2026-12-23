// expo-location is lockfile-pinned. Update its EXISTING recording notification
// only while that exact service is alive, not by creating a parallel FGS.
// Fail closed at prebuild if the reviewed provider source has changed.
const fs=require('node:fs'),path=require('node:path');
const MARKER='// VEYLQON_WORKOUT_NOTIFICATION_V1';
function transformLocationService(source){
 if(source.includes(MARKER))return source;
 const swap=(from,to)=>{
  if(source.split(from).length!==2)throw Error('Unsupported expo-location service source: '+from.slice(0,80));
  source=source.replace(from,to);
 };
 swap('import android.content.Context\n','import android.content.Context\nimport android.content.BroadcastReceiver\nimport android.content.IntentFilter\nimport android.os.SystemClock\nimport androidx.core.content.ContextCompat\n');
 swap('  private val mBinder: IBinder = ServiceBinder()\n',`  private val mBinder: IBinder = ServiceBinder()
  ${MARKER}
  private var workoutReceiver: BroadcastReceiver? = null
  private var workoutOptions: Bundle? = null
  private var workoutStartedAt = 0L
  private var workoutLastUpdate = 0L
  private var workoutLastSnapshot = 0L
  private var workoutLastTicking = true
  private fun isWorkoutChannel(): Boolean = mChannelId?.endsWith(":nova-health-location-v1") == true

  private fun startWorkoutUpdates(options: Bundle) {
    if (!isWorkoutChannel()) return
    workoutOptions = Bundle(options)
    if (workoutReceiver != null) return
    workoutStartedAt = SystemClock.elapsedRealtime()
    workoutLastUpdate = 0L
    workoutLastSnapshot = 0L
    val action = packageName + ".WORKOUT_METRICS"
    val receiver = object : BroadcastReceiver() {
      override fun onReceive(context: Context?, intent: Intent?) {
        if (intent?.action != action || workoutReceiver !== this || !isWorkoutChannel()) return
        val base = workoutOptions ?: return
        val sentAt = intent.getLongExtra("sentAt", 0)
        val snapshot = intent.getLongExtra("snapshotAt", 0)
        val elapsedMs = intent.getLongExtra("elapsedMs", -1)
        val ticking = intent.getBooleanExtra("ticking", true)
        if (sentAt < workoutStartedAt || snapshot < workoutLastSnapshot || elapsedMs !in 0L..86400000L) return
        val now = SystemClock.elapsedRealtime()
        if (workoutLastUpdate != 0L && now-workoutLastUpdate < 1800 && ticking == workoutLastTicking) return
        val title = intent.getStringExtra("title")?.take(100) ?: return
        val body = intent.getStringExtra("body")?.take(240) ?: return
        val live = Bundle(base).apply {
          putString("notificationTitle", title)
          putString("notificationBody", body)
          putLong("workoutElapsedMs", elapsedMs)
          putBoolean("workoutTicking", ticking)
        }
        try {
          (getSystemService(NOTIFICATION_SERVICE) as NotificationManager).notify(mServiceId, buildServiceNotification(live))
          workoutLastUpdate = now
          workoutLastSnapshot = snapshot
          workoutLastTicking = ticking
        } catch (_: Exception) {
          // A denied notification permission must not stop or crash GPS recording.
        }
      }
    }
    try {
      ContextCompat.registerReceiver(this, receiver, IntentFilter(action), ContextCompat.RECEIVER_NOT_EXPORTED)
      workoutReceiver = receiver
    } catch (_: Exception) {
      workoutOptions = null
    }
  }

  private fun stopWorkoutUpdates() {
    val receiver = workoutReceiver
    workoutReceiver = null
    workoutOptions = null
    if (receiver != null) try { unregisterReceiver(receiver) } catch (_: IllegalArgumentException) {}
  }

  override fun onDestroy() {
    stopWorkoutUpdates()
    super.onDestroy()
  }
`);
 swap('  fun stop() {\n    stopForeground(true)','  fun stop() {\n    stopWorkoutUpdates()\n    stopForeground(true)');
 swap('    startForeground(mServiceId, notification)\n  }','    startForeground(mServiceId, notification)\n    startWorkoutUpdates(serviceOptions)\n  }');
 swap('    body?.let { builder.setContentText(body) }\n',`    body?.let { builder.setContentText(body) }
    if (isWorkoutChannel()) {
      builder.setOnlyAlertOnce(true).setOngoing(true).setVisibility(Notification.VISIBILITY_PRIVATE)
      body?.let { builder.setStyle(Notification.BigTextStyle().bigText(it)) }
      if (serviceOptions.containsKey("workoutElapsedMs")) {
        val elapsed = serviceOptions.getLong("workoutElapsedMs").coerceIn(0L, 86400000L)
        val ticking = serviceOptions.getBoolean("workoutTicking")
        builder.setWhen(System.currentTimeMillis() - elapsed).setShowWhen(ticking).setUsesChronometer(ticking)
      }
    }
`);
 return source;
}
function patchHealthLocation(projectRoot){
 const entry=require.resolve('expo-location/package.json',{paths:[projectRoot]});
 const version=JSON.parse(fs.readFileSync(entry,'utf8')).version;
 if(version!=='55.1.15')throw Error('Review workout notification patch for expo-location '+version);
 const service=path.join(path.dirname(entry),'android/src/main/java/expo/modules/location/services/LocationTaskService.kt');
 const old=fs.readFileSync(service,'utf8'),next=transformLocationService(old);
 if(next!==old)fs.writeFileSync(service,next);
 return service;
}
module.exports={transformLocationService,patchHealthLocation};

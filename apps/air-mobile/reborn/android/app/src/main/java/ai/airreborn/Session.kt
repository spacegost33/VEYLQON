package ai.airreborn

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

class Session(private val ctx:Context) {
    private val p=ctx.getSharedPreferences("air_settings",Context.MODE_PRIVATE)
    private val alias="air_session_key"
    private fun key():SecretKey {
        val ks=KeyStore.getInstance("AndroidKeyStore"); ks.load(null)
        return (ks.getKey(alias,null) as? SecretKey) ?: KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore").apply {
            init(KeyGenParameterSpec.Builder(alias,KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build())
        }.generateKey()
    }
    fun save(token:String, expires:String, verified:Boolean) {
        require(token.matches(Regex("[A-Za-z0-9_-]{43}")))
        val expiry=java.time.Instant.parse(expires).toEpochMilli()
        require(expiry>System.currentTimeMillis())
        val c=Cipher.getInstance("AES/GCM/NoPadding"); c.init(Cipher.ENCRYPT_MODE,key())
        val b=c.iv+c.doFinal(token.toByteArray(Charsets.UTF_8))
        p.edit().putString("token",Base64.encodeToString(b,Base64.NO_WRAP)).putLong("expires",expiry).putBoolean("verified",verified).apply()
    }
    fun active():Boolean=p.getBoolean("verified",false)&&p.getLong("expires",0)>System.currentTimeMillis()&&p.contains("token")
    fun token():String?=if(active()) rawToken() else null
    fun rawToken():String?=try {
        require(p.getLong("expires",0)>System.currentTimeMillis())
        p.getString("token",null)?.let{
            val raw=Base64.decode(it,Base64.DEFAULT); val c=Cipher.getInstance("AES/GCM/NoPadding")
            c.init(Cipher.DECRYPT_MODE,key(),GCMParameterSpec(128,raw.copyOfRange(0,12)))
            String(c.doFinal(raw.copyOfRange(12,raw.size)),Charsets.UTF_8)
        }
    } catch(e:Exception){null}
    fun defer(text:String){
        require(text.length in 1..1200)
        val c=Cipher.getInstance("AES/GCM/NoPadding");c.init(Cipher.ENCRYPT_MODE,key())
        val bytes=c.iv+c.doFinal(text.toByteArray(Charsets.UTF_8))
        p.edit().putString("deferred",Base64.encodeToString(bytes,Base64.NO_WRAP)).apply()
    }
    fun deferred():String?=try{
        if(!active())null else p.getString("deferred",null)?.let{val raw=Base64.decode(it,Base64.DEFAULT);val c=Cipher.getInstance("AES/GCM/NoPadding");c.init(Cipher.DECRYPT_MODE,key(),GCMParameterSpec(128,raw.copyOfRange(0,12)));String(c.doFinal(raw.copyOfRange(12,raw.size)),Charsets.UTF_8)}
    }catch(_:Exception){null}
    fun clearDeferred(){p.edit().remove("deferred").apply()}
    var followupSeconds:Int
        get()=p.getInt("followup",60).coerceIn(60,300)
        set(v){p.edit().putInt("followup",v.coerceIn(60,300)).apply()}
    fun clear(){p.edit().remove("token").remove("expires").remove("verified").remove("cloud").remove("cloudDialogue").remove("headsetBargeIn").remove("deferred").apply()}
    fun verify(ok:Boolean){p.edit().putBoolean("verified",ok).apply()}
    var name:String
        get()=p.getString("name","AIR") ?: "AIR"
        set(v){p.edit().putString("name",v.trim().take(32).ifBlank{"AIR"}).apply()}
    var language:String
        get()=p.getString("language","en-IN")?:"en-IN"
        set(v){p.edit().putString("language",v).apply()}
    var cloudDialogue:Boolean
        get()=p.getBoolean("cloudDialogue",false)&&cloud
        set(v){p.edit().putBoolean("cloudDialogue",v).apply();if(!v)AirDialogue.clear()}
    var headsetBargeIn:Boolean
        get()=p.getBoolean("headsetBargeIn",false)
        set(v){p.edit().putBoolean("headsetBargeIn",v).apply()}
    var cloud:Boolean
        get()=p.getBoolean("cloud",false)
        set(v){if(!v){p.edit().putBoolean("cloud",false).remove("cloudDialogue").apply();AirDialogue.clear()}else p.edit().putBoolean("cloud",true).apply()}
}

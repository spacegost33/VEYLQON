package com.veylqon.ownervoice
fun main() {
    val silence = ShortArray(16000*4)
    check(!OwnerVoiceCore.quality(silence))
    check(!OwnerVoiceCore.quality(ShortArray(16000){1000}))
    check(!OwnerVoiceCore.quality(ShortArray(16000*4){32767}))
    val signal = ShortArray(16000*4){if(it%2==0) 1000 else -1000}
    check(OwnerVoiceCore.quality(signal))
    check(!OwnerVoiceCore.quality(ShortArray(16000*16){1000}))
    check(OwnerVoiceCore.quality(ShortArray(16000*11){1000}))
    val a = FloatArray(16).apply { this[0]=1f }
    val b = FloatArray(16).apply { this[1]=1f }
    val c = FloatArray(16).apply { this[0]=0.9f;this[1]=0.1f }
    check(OwnerVoiceCore.score(a,a)!! > 0.99)
    check(OwnerVoiceCore.score(a,b)!! == 0.0)
    check(OwnerVoiceCore.unit(FloatArray(16)) == null)
    check(OwnerVoiceCore.unit(FloatArray(16){Float.NaN}) == null)
    check(OwnerVoiceCore.template(listOf(a,b,c),0.8)==null)
    val template=OwnerVoiceCore.template(listOf(a,c,a),0.8)!!
    check(OwnerVoiceCore.score(template,a)!! > 0.99)
    var sameAccount = true
    val epoch = OwnerVoiceEpoch { sameAccount }
    val first = epoch.lease()
    check(!epoch.cancelled(first))
    epoch.invalidate()
    check(epoch.cancelled(first))
    val second = epoch.lease()
    sameAccount = false
    check(epoch.cancelled(second))
    sameAccount = true
    epoch.invalidate()
    check(epoch.cancelled(second))
    println("Owner voice core and cancellation/account lease checks passed")
}

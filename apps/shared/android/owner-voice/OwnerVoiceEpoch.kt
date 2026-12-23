package com.veylqon.ownervoice

import java.util.concurrent.atomic.AtomicLong

/** Generation lease invalidates a captured turn after cancel/switch; caller rechecks before routing. */
internal class OwnerVoiceEpoch(private val isCurrent: () -> Boolean) {
    private val generation = AtomicLong(0)
    fun lease(): Long = generation.get()
    fun invalidate() { generation.incrementAndGet() }
    fun cancelled(lease: Long): Boolean = generation.get()!=lease || !isCurrent()
}

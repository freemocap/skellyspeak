package com.freemocap.skellyspeak

import org.junit.Assert.*
import org.junit.Test

class DrawingTest {
    private val lost = "[ERROR:vulkan_queue.cc(12)] Failed vulkan call. Error: -4, vkQueueSubmit"

    @Test fun aChipThatKeepsFailingIsNotAskedAgain() {
        assertTrue(Drawing.failed(generateSequence { lost }.take(40)))
        assertTrue(Drawing.failed(generateSequence { "SharedContextState context lost via Skia." }.take(40)))
    }

    @Test fun aSingleComplaintIsNoFailure() {
        assertFalse(Drawing.failed(sequenceOf(lost, "SharedContextState context lost via Skia.")))
        assertFalse(Drawing.failed(generateSequence { "Unrelated line of this app" }.take(4000)))
        assertFalse(Drawing.failed(emptySequence()))
    }
}

//! Shared recognizer execution. Recording inspection and product publication remain with owners.
use super::*;
use crate::ai::{
    audio::TranscriptionRequest,
    results::{self, Retained},
};

impl Application {
    pub(super) fn transcription_authority(
        &self,
        target: &access::ResolvedTarget,
        install: &str,
    ) -> Result<()> {
        let store = self.lock()?;
        if store.learner_id()? != install {
            return Err(AppError::new(
                ErrorCode::SessionExpired,
                "Workspace changed during transcription.",
            ));
        }
        crate::ai::connections::speech_routing::validate_access(
            &store.connection,
            access::Capability::Transcription,
            target,
        )?;
        if crate::ai::connections::configuration::config(&store.connection)?.paused {
            return Err(AppError::new(
                ErrorCode::AdmissionHeld,
                "Transcription stopped: AI execution is paused.",
            ));
        }
        Ok(())
    }

    pub(crate) async fn shared_transcription(
        self: &Arc<Self>,
        target: access::ResolvedTarget,
        input: TranscriptionRequest,
        install: String,
        consumer: &str,
        validate_consumer: impl Fn() -> Result<()>,
    ) -> Result<Retained> {
        validate_consumer()?;
        if input.wav.is_empty() || input.wav.len() > 25 * 1024 * 1024 {
            return Err(AppError::new(
                ErrorCode::Validation,
                "Recording must contain audio and be at most 25 MB.",
            ));
        }
        audio::validate_transcription_language(&target, &input.language)?;
        // The recording is put away while it is on its way, and nobody has to wait for that before.
        let keeping = tauri::async_runtime::spawn_blocking({
            let (state, recording, wav) = (self.clone(), consumer.to_owned(), input.wav.clone());
            move || -> Result<()> {
                let packed = crate::speech::packed::pack(&wav);
                let store = state.lock()?;
                crate::ai::content::save_packed_recording(
                    &store.connection,
                    &recording,
                    &wav,
                    packed.as_deref(),
                )
            }
        });
        let key = results::transcription::request_key(&target, &input, &install)?;
        let (subscription, producer) = self.transcription_pending.subscribe(key.clone())?;
        if let Some(producer) = producer {
            let producer = Arc::new(producer);
            let prepared = super::native_transcription::begin(
                self,
                target,
                input,
                install.clone(),
                key,
                &producer,
            )?;
            let state = self.clone();
            tauri::async_runtime::spawn(async move {
                let result =
                    super::native_transcription::execute(&state, &install, &producer, prepared)
                        .await;
                if let Ok(producer) = Arc::try_unwrap(producer) {
                    producer.finish(result);
                }
            });
        }
        super::native_speech::associate(&self.lock()?.connection, consumer, subscription.id())?;
        let result = subscription.wait();
        tokio::pin!(result);
        loop {
            tokio::select! {
                result = &mut result => {
                    validate_consumer()?;
                    // What was understood does not wait until the recording has been put away.
                    tauri::async_runtime::spawn(async move {
                        let kept = keeping.await.map_err(|cause| {
                            crate::diagnostics::failures::join(&cause, "recording_kept", internal())
                        });
                        if let Err(error) = kept.and_then(|kept| kept) {
                            crate::diagnostics::failures::report("recording_kept", &error);
                        }
                    });
                    return result;
                },
                _ = tokio::time::sleep(Duration::from_millis(50)) => validate_consumer()?,
            }
        }
    }
}

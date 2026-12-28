-- Whoever has talked already goes on at the level of the chat they last used in each language, and is asked
-- in the way that goes with it. Nothing has been too hard yet as far as anybody knows, so one whole
-- sentence of their own is still worth a step.
INSERT INTO pacing_moves(learner_id,language_id,variety_id,side,source_kind,source_id,cause,step,in_a_row,found,below,policy_id)
WITH last_used AS (
    SELECT c.language_id,json_extract(s.settings,'$.varietyId') AS variety_id,
           CASE json_extract(s.settings,'$.difficulty')
               WHEN 'absolute_zero' THEN 0 WHEN 'beginner' THEN 1 WHEN 'intermediate' THEN 2
               WHEN 'advanced' THEN 3 ELSE 4 END AS level,
           ROW_NUMBER() OVER (PARTITION BY c.language_id ORDER BY c.last_used DESC,c.id) AS place
    FROM conversations c JOIN conversation_settings s ON s.conversation_id=c.id
    WHERE EXISTS(SELECT 1 FROM messages m WHERE m.conversation_id=c.id AND m.role='user')
)
SELECT learner.id,language_id,variety_id,side.name,'upgrade','format-83:'||language_id,'began',
       MIN(level,side.top),0,0,0,'before-pacing'
FROM last_used CROSS JOIN learner
CROSS JOIN (SELECT 'understanding' AS name,4 AS top UNION ALL SELECT 'speaking',2) AS side
WHERE place=1 ORDER BY language_id,side.name DESC;

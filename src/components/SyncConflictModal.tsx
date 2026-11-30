import React, { useEffect, useState } from 'react';
import { Cloud, Monitor } from 'lucide-react';
import type { TripleTriadSyncConflict } from '../state/cloudSync';

interface SyncConflictModalProps {
  conflict: TripleTriadSyncConflict | null;
  onResolve: (choice: 'keep_cloud' | 'use_local') => Promise<void>;
}

export const SyncConflictModal: React.FC<SyncConflictModalProps> = ({
  conflict,
  onResolve,
}) => {
  const [resolving, setResolving] = useState<'keep_cloud' | 'use_local' | null>(null);

  useEffect(() => {
    setResolving(null);
  }, [conflict]);

  if (!conflict) return null;

  const handleChoice = async (choice: 'keep_cloud' | 'use_local') => {
    setResolving(choice);
    try {
      await onResolve(choice);
    } finally {
      setResolving(null);
    }
  };

  return (
    <div
      className="tt-conflict-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tt-conflict-title"
    >
      <div className="tt-conflict-modal">
        <h2 id="tt-conflict-title">Choose Which SeeD Save to Keep</h2>
        <p className="tt-muted">
          Both this device and your cloud account have different Triple Triad progress. Select
          which save to keep so no cards, regional rules, or CC Group progress is lost.
        </p>

        <div className="tt-conflict-grid">
          <div className="tt-conflict-card">
            <div className="tt-conflict-card__head">
              <Monitor size={16} />
              <strong>This Device (Local)</strong>
            </div>
            <ul className="tt-conflict-stats tt-tabular">
              <li>Album: {conflict.localSummary.cardsCollected}/110</li>
              <li>NPCs Defeated: {conflict.localSummary.defeatedNpcs}</li>
              <li>CC Group Stage: {conflict.localSummary.ccGroupStage}</li>
              <li>Queen Step: {conflict.localSummary.queenQuestStep}</li>
              <li>Wins: {conflict.localSummary.wins}</li>
            </ul>
            <small className="tt-conflict-time">
              Updated:{' '}
              {conflict.localUpdatedAt
                ? new Date(conflict.localUpdatedAt).toLocaleString()
                : 'On this device'}
            </small>
            <button
              type="button"
              className="tt-btn tt-btn--ghost tt-btn--full"
              disabled={resolving !== null}
              onClick={() => void handleChoice('use_local')}
            >
              {resolving === 'use_local' ? 'Uploading…' : 'Use Local & Overwrite Cloud'}
            </button>
          </div>

          <div className="tt-conflict-card is-cloud">
            <div className="tt-conflict-card__head">
              <Cloud size={16} />
              <strong>Cloud Save (Rev {conflict.serverSave.revision})</strong>
            </div>
            <ul className="tt-conflict-stats tt-tabular">
              <li>Album: {conflict.serverSave.summary.cardsCollected}/110</li>
              <li>NPCs Defeated: {conflict.serverSave.summary.defeatedNpcs}</li>
              <li>CC Group Stage: {conflict.serverSave.summary.ccGroupStage}</li>
              <li>Queen Step: {conflict.serverSave.summary.queenQuestStep}</li>
              <li>Wins: {conflict.serverSave.summary.wins}</li>
            </ul>
            <small className="tt-conflict-time">
              Updated: {new Date(conflict.serverSave.updatedAt).toLocaleString()}
            </small>
            <button
              type="button"
              className="tt-btn tt-btn--gold tt-btn--full"
              disabled={resolving !== null}
              onClick={() => void handleChoice('keep_cloud')}
            >
              {resolving === 'keep_cloud' ? 'Loading…' : 'Keep Cloud Save'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

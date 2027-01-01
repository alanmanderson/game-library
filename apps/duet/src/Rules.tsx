import { EyeOff, Fingerprint, Skull, UserRound } from 'lucide-react';

export function Rules() {
  return (
    <div className="rules">
      <p className="lead">Two operatives. Fifteen agents. One shared mission.</p>
      <p>
        You each have a different secret key to the same 25 words. Give clues to help your partner
        find the green agents on <strong>your</strong> key. Their key tells them which words you
        need to find. Find all 15 agents together to win.
      </p>
      <div className="rule-roles">
        <span>
          <Fingerprint /> Agent: keep going
        </span>
        <span>
          <UserRound /> Bystander: turn ends
        </span>
        <span>
          <Skull /> Assassin: both lose
        </span>
      </div>
      <h3>1. Give a clue</h3>
      <p>
        Look at My secret key. Send one word and a number: <strong>Orbit · 2</strong> might point to
        MOON and SATELLITE. Clues must be about meaning, not spelling or position. Do not use an
        uncovered board word, its forms, or a meaningful part of it.
      </p>
      <h3>2. Make contact</h3>
      <p>
        Your partner taps a word, then confirms. Make at least one guess. After a green agent, keep
        guessing or end the turn. <strong>There is no guess limit</strong>, even beyond the clue
        number. Old clues still count. A clue of zero means “avoid these,” but still requires a
        guess.
      </p>
      <h3>3. Switch roles</h3>
      <p>
        Ending a turn spends one timer token. A bystander also ends the turn and uses a token. Its
        mark applies only to the person who guessed it; the other player can still guess that word.
        A found agent is safe for both of you, regardless of the other key.
      </p>
      <p>
        Found agents have a checkmarked <strong>YOU</strong> or <strong>PARTNER</strong> badge,
        showing who guessed them. In <strong>My secret key</strong>, every tile keeps its original
        color and role icon, even after it is found. A checked tile is already safe, even if your
        original key shows an assassin.
      </p>
      <h3>When time runs out</h3>
      <p>
        Sudden death is one final chance. No new clues. Either player can guess, one word at a time.
        Any bystander or assassin loses the game. Use the mission log to review earlier clues, and
        only discuss who guesses next.
      </p>
      <h3>Keep your intelligence private</h3>
      <p>
        <EyeOff size={16} className="inline-icon" /> Only you can see your key. It has nine agents
        and three assassins; three agents overlap with your partner’s key. Don’t share colors,
        remaining counts, or extra hints. Once all agents on your key are found, your partner gives
        all remaining clues automatically.
      </p>
      <details>
        <summary>City missions and campaigns</summary>
        <p>
          Each city has a time-token budget and a bystander-token budget. Cairo 9/5, for example,
          starts with nine time tokens, five of them bystander tokens. The counters above the board
          always show what remains. Bystanders are not a hard mistake limit: after those tokens run
          out, a bystander costs two time tokens. With only one left, that mistake loses.
        </p>
        <p>
          Practice any city using City mission, or start a campaign in Prague. Winning a city
          unlocks its connected cities; a sudden-death win counts too. Completed cities can be
          replayed. Both players still agree before returning to the lobby for the next mission.
        </p>
        <p>
          Save the eight-character campaign code. It restores shared progress in any new room, even
          on a new browser. It is separate from the six-character room code and does not restore a
          private seat. Campaign progress is saved on the server without a login.
        </p>
      </details>
      <details>
        <summary>Custom missions & advanced play</summary>
        <p>
          Standard has nine timer tokens. Relaxed has eleven. Custom missions set total turns and
          bystander tokens separately. End a turn using a safe token first. A bystander uses a
          bystander token; when none remain, it costs <strong>two safe tokens</strong>. If only one
          safe token remains, you lose.
        </p>
        <p>
          Before giving a clue, you may permanently pass. Your partner then gives all remaining
          clues. When neither player can give clues, sudden death starts, even with tokens left. If
          both choose to pass, this app also starts sudden death.
        </p>
        <p>
          The app checks one-word clues and exact board matches. You adjudicate word forms, compound
          words, and meaning yourselves. Agree on any relaxed clue conventions before play.
        </p>
      </details>
      <details>
        <summary>Scoring & room privacy</summary>
        <p>
          A win earns three points per unused token, one per token used to safely end a turn, and
          minus one for sudden death. The winning normal turn also spends a token, counted here as a
          safe end. We use the same formula for custom missions; compare scores within a mission.
        </p>
        <p>
          Only two seats can join a room. Your seat is saved on this browser, so use the same
          browser to reconnect. Keep the room link private. Rooms expire after 30 days without
          activity. Clearing browser storage loses your seat; a room code alone cannot reclaim it.
        </p>
      </details>
      <a
        className="text-link"
        href="https://filemanager.czechgames.com/storage/files/codenames-duet/rules/codenames-duet-rules-en.pdf"
        target="_blank"
        rel="noreferrer"
      >
        Official Codenames Duet rules ↗
      </a>
      <a
        className="text-link"
        href="https://filemanager.czechgames.com/storage/files/codenames-duet-2017/rules/codenames-duet-rules-en.pdf"
        target="_blank"
        rel="noreferrer"
      >
        Original mission-map rules ↗
      </a>
      <p className="fine-print">
        An unofficial family adaptation. Original interface and word selection; not affiliated with
        Czech Games Edition.
      </p>
    </div>
  );
}

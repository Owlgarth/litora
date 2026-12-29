"""What only the server may ask for: time limits, leaving, and ending a game without a winner."""

from hexgame.engine.commands import EndGame, ForceEndTurn, ResignSeat, SetController
from hexgame.engine.constants import CARD_VALUES
from hexgame.engine.context import Context, Rules, refuse
from hexgame.engine.events import GameWon, SeatControllerChanged, SeatResigned
from hexgame.engine.queries import over_limit
from hexgame.engine.rules.dice import finish_turn
from hexgame.engine.rules.progress import discard
from hexgame.engine.scoring import compute_vp
from hexgame.engine.words import ErrorCode


def force_end_turn(ctx: Context, command: ForceEndTurn) -> None:
    """The time is over. The turn ends as if the active player had ended it."""
    state = ctx.state
    # rule: TRN-11. The server first rolls and answers open decisions, so only the action phase can end like this.
    if state.pending or state.turn.phase != "ACTION":
        refuse(ErrorCode.WRONG_PHASE, "TRN-11")
    seat = state.turn.active
    while over_limit(state, seat):
        discard(
            ctx, seat, min(state.players[seat].progress_hand, key=lambda card: CARD_VALUES.index(state.cards[card]))
        )
    finish_turn(ctx, seat)


def set_controller(ctx: Context, command: SetController) -> None:
    """A bot takes over a seat, or the player comes back."""
    player = ctx.state.players[command.seat]
    # rule: TRN-12. Who has left for good never comes back.
    if player.resigned or player.controller == command.controller:
        refuse(ErrorCode.INVALID_PARAMS, "TRN-12")
    ctx.emit(SeatControllerChanged(command.seat, command.controller, command.reason))


def resign_seat(ctx: Context, command: ResignSeat) -> None:
    """A player leaves for good. The pieces and cards stay, and a bot plays the seat until the end."""
    player = ctx.state.players[command.seat]
    # rule: TRN-12
    if player.resigned:
        refuse(ErrorCode.INVALID_PARAMS, "TRN-12")
    ctx.emit(SeatResigned(command.seat))
    if player.controller == "human":
        ctx.emit(SeatControllerChanged(command.seat, "bot", "resigned"))


def end_game(ctx: Context, command: EndGame) -> None:
    # rule: VP-13. Nobody wins, but everybody keeps their points.
    points = {seat: compute_vp(ctx.state, seat) for seat in range(len(ctx.state.players))}
    ctx.emit(GameWon(None, command.reason, points))


RULES = Rules(
    system={
        "force_end_turn": force_end_turn,
        "set_controller": set_controller,
        "resign_seat": resign_seat,
        "end_game": end_game,
    }
)

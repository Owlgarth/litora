// What a person must be able to do in each situation, only with the screen.
// A command by its name, "decision:<kind>" for an answer, "card:<type>" for a progress card.
export const GOALS = {
  setup: {
    setup_first_village: ['place_setup_settlement', 'place_setup_route'],
    setup_second_city: ['place_setup_city', 'place_setup_route'],
  },
  building: {
    many_cards: ['build_road', 'build_city', 'build_city_wall'],
    ship_can_move: ['move_ship'],
    discover_tile: ['build_ship'],
    first_foreign_island: ['build_settlement'],
    longest_route_changes: ['build_road'],
  },
  dice: {
    big_harvest: ['roll_dice', 'end_turn'],
    gold_choice: ['roll_dice', 'decision:choose_gold_resources'],
    scholarship_free_resource: ['roll_dice', 'decision:choose_free_resource'],
  },
  seven: {
    seven_discard: ['decision:discard_cards'],
    seven_bandit: ['decision:choose_robber_or_pirate', 'decision:move_robber', 'decision:choose_steal_victim'],
    seven_corsair: ['decision:move_pirate'],
    bot_rolls_seven: ['decision:discard_cards'],
  },
  trading: {
    many_cards: ['bank_trade', 'propose_trade', 'cancel_trade'],
    harbor_rates: ['bank_trade'],
    offer_received: ['respond_trade'],
    offer_with_counter: ['respond_trade'],
  },
}

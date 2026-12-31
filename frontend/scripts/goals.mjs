// What a person must be able to do in each situation, only with the screen.
// A command by its name, "decision:<kind>" for an answer, "card:<type>" for a progress card.
// "tap:<what>" is something that sends nothing by itself, and "auto:<command>" is what the page has to send without a tap.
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
    'big_harvest stats': ['roll_dice', 'tap:stats'],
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
    'offer_received refuse_all': ['tap:refuse', 'auto:respond_trade'],
    'offer_too_dear refuse_poor': ['tap:refuse_poor'],
    'many_cards talk': ['tap:talk', 'end_turn'],
    'many_cards refused': ['tap:greedy_offer', 'auto:cancel_trade'],
  },
  cards_order: {
    'many_cards order': ['tap:card_order', 'end_turn'],
  },
  harbors: {
    'many_cards look': ['tap:harbors', 'end_turn'],
  },
  tools: {
    'many_cards tools': ['tap:tools', 'end_turn'],
  },
  wardens: {
    many_cards: ['recruit_knight', 'activate_knight', 'promote_knight'],
    crowded_board: ['move_knight'],
    warden_can_push: ['displace_knight'],
    warden_pushed_away: ['decision:relocate_displaced_knight'],
    warden_chases_bandit: ['chase_robber'],
    warden_chases_corsair: ['chase_pirate'],
  },
  raiders: {
    raiders_lose_choose_city: ['roll_dice', 'decision:choose_pillaged_city'],
    raiders_best_defender: ['roll_dice', 'end_turn'],
    raiders_tie_choose_deck: ['roll_dice', 'decision:choose_progress_deck'],
    raiders_and_seven: ['roll_dice', 'decision:discard_cards', 'decision:choose_robber_or_pirate'],
  },
  improvements: {
    capital_gained: ['improve_city'],
    capital_taken_over: ['improve_city'],
  },
  cards: {
    fifth_progress_card: ['discard_progress_card', 'end_turn'],
    card_set_dice: ['card:set_dice'],
    card_discount_improvement: ['card:discount_improvement'],
    card_free_wall: ['card:free_wall'],
    card_swap_numbers: ['card:swap_numbers'],
    card_grain_harvest: ['card:grain_harvest'],
    card_cheap_city: ['card:cheap_city'],
    card_ore_harvest: ['card:ore_harvest'],
    card_free_roads: ['card:free_roads', 'decision:place_free_route'],
    card_free_promotions: ['card:free_promotions'],
    card_commodity_exchange: ['card:commodity_exchange', 'commodity_exchange_offer'],
    card_take_from_leader: ['card:take_from_leader', 'decision:pick_cards_from_hand'],
    card_place_merchant: ['card:place_merchant'],
    card_trade_rate_boost: ['card:trade_rate_boost'],
    card_take_resource_type: ['card:take_resource_type'],
    card_take_commodity_type: ['card:take_commodity_type'],
    card_remove_route: ['card:remove_route'],
    card_steal_progress_card: ['card:steal_progress_card', 'decision:pick_progress_card'],
    card_activate_all_knights: ['card:activate_all_knights'],
    card_force_displace: ['card:force_displace'],
    card_robber_tax: ['card:robber_tax'],
    card_defect_knight: ['card:defect_knight', 'decision:place_defected_knight'],
    card_leader_gifts: ['card:leader_gifts'],
    card_leaders_discard: ['card:leaders_discard'],
  },
  end: {
    one_point_before_victory: ['build_settlement'],
  },
}

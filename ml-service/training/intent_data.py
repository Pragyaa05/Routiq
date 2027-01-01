"""
Training data for the assistant's intent classifier.
Each label is the NAME of the ERP tool that should answer the question.
'out_of_scope' = anything the assistant should NOT try to answer (greetings, weather, jokes ...).
Includes some Hinglish (Hindi in English letters) because that is how many users really type.
"""
import random

INTENTS = {
    "get_shipment_summary": [
        "how many shipments are in transit", "give me a shipment summary", "what is the status of all shipments",
        "overview of shipments", "how many shipments do we have", "shipment status overview", "how many shipments are delivered",
        "how many bookings are pending", "show shipment counts by status", "total shipments right now",
        "what is happening with our shipments", "how many shipments were dispatched", "shipments by status",
        "kitni shipments in transit hain", "shipments ka summary dikhao", "total shipments kitni hain", "shipment status kya hai",
    ],
    "get_high_risk_shipments": [
        "which shipments have a high delay risk", "which shipments may be delayed", "show risky shipments",
        "which deliveries are likely to be late", "shipments at risk of delay", "any shipment that might arrive late",
        "what is likely to get delayed", "high risk deliveries", "predict which shipments will be late",
        "which loads are in danger of missing the deadline", "delay predictions for active shipments", "show me delay probability",
        "which shipments will probably be delayed", "list shipments with high chance of delay",
        "kaun si shipment late ho sakti hai", "delay risk wali shipments dikhao", "kaunsi delivery late hone wali hai",
    ],
    "get_delayed_shipments": [
        "which shipments were delayed", "show late deliveries", "recent delays", "what arrived late",
        "list shipments that were delivered late", "how many hours late were deliveries", "past delayed shipments",
        "which deliveries missed the deadline", "late delivered shipments", "show shipments that got delayed last week",
        "which shipments reached late", "history of late shipments", "deliveries that were late",
        "kaunsi shipments late deliver hui", "late hui deliveries dikhao", "kaunsi delivery late pahunchi",
    ],
    "get_vehicles_needing_attention": [
        "which vehicles require attention", "which trucks need maintenance", "vehicles due for service",
        "show vehicles with breakdown history", "which trucks are in bad condition", "maintenance alerts",
        "which vehicles should be serviced", "vehicles that need repair", "show vehicles needing maintenance",
        "which trucks have too many breakdowns", "vehicle health check", "which vehicle is overdue for service",
        "kaunsi gaadi ko service chahiye", "kaunse vehicles ko maintenance chahiye", "gaadiyon ki maintenance ki halat dikhao",
    ],
    "get_cost_anomalies": [
        "show unusual expenses", "which expenses look abnormal", "any suspicious costs", "flagged expenses",
        "cost anomalies", "unusually high fuel costs", "which trips had overspending", "abnormal toll charges",
        "expense alerts", "show expenses that are too high", "which shipments have strange costs", "detect abnormal expenses",
        "kaunse kharche zyada hain", "ajeeb kharche dikhao", "fuel kharcha zyada kahan hua",
    ],
    "get_demand_forecast": [
        "forecast demand for next week", "how many shipments will we get tomorrow", "predict shipment volume",
        "demand forecast for the next 14 days", "how many vehicles will we need next week", "expected bookings next month",
        "capacity planning for next week", "how busy will we be", "future demand", "shipment forecast",
        "how many trucks do we need in the coming days", "predict upcoming demand", "what is the expected load next week",
        "agle hafte kitni shipments aayengi", "demand forecast dikhao", "kal kitni gaadiyan chahiye",
    ],
    "get_fleet_status": [
        "how many vehicles are available", "fleet status", "how many drivers are free", "which trucks are on a trip",
        "available drivers and vehicles", "how many trucks are idle", "show fleet availability", "vehicles on trip",
        "how many drivers do we have", "list available vehicles", "are any trucks free", "driver availability",
        "kitni gaadiyan available hain", "kitne drivers free hain", "fleet ka status batao",
    ],
    "get_top_delay_routes": [
        "which routes are most delayed", "most delay prone routes", "worst routes for delays",
        "which lanes have the most late deliveries", "routes with highest delay rate", "problematic routes",
        "route wise delay analysis", "which route has the most delays", "slowest routes", "delay by route",
        "kaunse routes pe sabse zyada delay hota hai", "sabse kharab route kaun sa hai", "route wise delay dikhao",
    ],
    "out_of_scope": [
        "hello", "hi", "hey there", "thanks", "thank you", "what is the weather today", "tell me a joke", "who are you",
        "what is the capital of france", "how are you", "good morning", "write a poem", "what is 2 plus 2", "bye", "goodbye",
        "play some music", "who won the cricket match", "what can you do", "help", "what is your name",
        "recommend a movie", "how do i cook rice", "translate this to french", "what time is it", "tell me about yourself",
        "kya haal hai", "mausam kaisa hai", "namaste", "kaun ho tum", "dhanyavaad", "who is the prime minister of india",
        "what is the price of gold", "explain quantum physics", "can you sing", "lol", "ok", "nice", "sounds good",
    ],
}

PREFIXES = ["", "", "please ", "can you ", "show me ", "tell me ", "i want to know ", "quick question: ", "could you tell me ", "hey, "]
SUFFIXES = ["", "", "?", " please", " right now", " today", " for me", " quickly"]


def build_train(seed=42):
    rnd = random.Random(seed)
    X, y = [], []
    for label, seeds in INTENTS.items():
        for s in seeds:
            X.append(s); y.append(label)
            if label == "out_of_scope":
                continue
            for _ in range(5):                                   # light, random augmentation
                X.append(f"{rnd.choice(PREFIXES)}{s}{rnd.choice(SUFFIXES)}".strip()); y.append(label)
    return X, y


# NEW phrasings written separately from the training seeds (honest test: the model has never seen these)
TEST = {
    "get_shipment_summary": ["number of shipments by status", "how many orders are being delivered right now", "give me the shipments dashboard numbers",
                             "status breakdown please", "what's our current shipment count", "how are we doing on shipments overall"],
    "get_high_risk_shipments": ["which orders might not reach on time", "list consignments with a chance of delay", "anything at risk of missing delivery time",
                                "show shipments the model thinks will be late", "which trips are likely to run behind schedule", "delay warnings for ongoing shipments"],
    "get_delayed_shipments": ["show me deliveries that came late recently", "which consignments reached after the deadline", "how late were the last few deliveries",
                              "list of overdue delivered shipments", "recent shipments that were not on time", "which ones were delivered behind schedule"],
    "get_vehicles_needing_attention": ["which trucks need servicing soon", "list vehicles with repair issues", "any vehicle that needs a check up",
                                       "which lorries have had many breakdowns", "maintenance needed for which vehicles", "vehicles in poor condition"],
    "get_cost_anomalies": ["any strange expenses recently", "which trip costs look too high", "flag expenses that seem off",
                           "spot overspending on fuel", "are there abnormal toll or fuel bills", "show cost outliers"],
    "get_demand_forecast": ["what will demand look like next week", "predict the number of shipments for the coming days", "how many trucks should we keep ready next week",
                            "expected load in the next 30 days", "will next week be busy", "projected bookings for tomorrow"],
    "get_fleet_status": ["how many trucks are free right now", "show me idle vehicles and drivers", "are there drivers available",
                         "current fleet availability", "number of vehicles currently on trips", "which vehicles can i assign today"],
    "get_top_delay_routes": ["which lanes have the worst delay record", "routes where deliveries often run late", "rank routes by lateness",
                             "most problematic corridors", "where do we get the most delays geographically", "route performance by delay"],
    "out_of_scope": ["good evening", "what's the weather like in delhi", "can you sing a song", "who is the president of america", "thank you so much",
                     "what is machine learning", "tell me something funny", "bye bye", "how old are you", "suggest a good restaurant"],
}

# Hinglish questions to try after training (not part of the accuracy score)
DEMO = ["kaun si shipment late ho sakti hai", "kitni gaadiyan free hain", "agle hafte ka demand kitna hoga", "sabse zyada delay kis route pe hai",
        "how many trucks are on the road", "which vehicles should go for service", "what is the weather", "shipmnts at risk of delay"]

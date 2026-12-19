package local.lml.player;

import java.util.*;

// Keep the original sequence so switching shuffle off never changes the current song.
final class PlayOrder {

  final List<String> base = new ArrayList<>(), queue = new ArrayList<>();

  int start(List<String> ids, int index, boolean shuffle, List<String> pending) {
    base.clear();
    base.addAll(new LinkedHashSet<>(ids));
    String current = ids.get(index);
    if (
      shuffle && pending != null && pending.size() == base.size() && new HashSet<>(pending).containsAll(base)
    ) {
      queue.clear();
      queue.addAll(pending);
      return queue.indexOf(current);
    }
    return switchMode(current, shuffle);
  }

  int switchMode(String current, boolean shuffle) {
    queue.clear();
    queue.addAll(base);
    if (shuffle) {
      queue.remove(current);
      Collections.shuffle(queue);
      queue.add(0, current);
    }
    return queue.indexOf(current);
  }

  // Play id right after current: one copy of it in each list, wherever it was waiting.
  int playNext(String id, int index) {
    String current = queue.get(index);
    for (int at = queue.size() - 1; at >= 0; at--) if (at != index && queue.get(at).equals(id)) {
      queue.remove(at);
      if (at < index) index--;
    }
    queue.add(index + 1, id);
    base.remove(id);
    base.add(base.indexOf(current) + 1, id);
    return index;
  }

  // The page sends the queue in its new order after a drag; accept it only when it holds the
  // same songs, and keep playing the same position.
  int reorder(List<String> ids, int from, int to, int index) {
    if (ids.size() != queue.size() || from < 0 || to < 0 || from >= ids.size() || to >= ids.size()) return index;
    List<String> moved = new ArrayList<>(queue);
    moved.add(to, moved.remove(from));
    if (!moved.equals(ids)) return index;
    queue.clear();
    queue.addAll(ids);
    if (from == index) return to;
    if (from < index && to >= index) return index - 1;
    if (from > index && to <= index) return index + 1;
    return index;
  }

  // With repeat off a finished queue keeps going: ten random songs, as on the home page.
  boolean extend(Collection<String> library, String current) {
    List<String> pick = new ArrayList<>(library);
    Collections.shuffle(pick);
    List<String> more = new ArrayList<>();
    for (String id : pick.subList(0, Math.min(10, pick.size()))) if (!queue.contains(id)) more.add(id);
    if (more.isEmpty()) for (String id : pick.subList(0, Math.min(10, pick.size()))) if (!id.equals(current)) more.add(id);
    queue.addAll(more);
    base.addAll(more);
    return !more.isEmpty();
  }

  void retain(Set<String> ids) {
    base.retainAll(ids);
    queue.retainAll(ids);
  }
}
